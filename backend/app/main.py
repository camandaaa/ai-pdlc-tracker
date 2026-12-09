from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from pydantic import ValidationError
from sqlmodel import Session, select

from app import orchestrator, change_sets
from app.artifacts import update, ArtifactError
from app.revisions import bump, revision, ConflictError
from fastapi.responses import JSONResponse
from app.config import PRODUCT_SLUG
from app.llm import LLMError
from app.models import Member, Project, ProjectVersion, ResearchSource, ChangeSet, engine, init_db
from app.schemas import (
    ARTIFACT_SCHEMAS, ChatIn, ChatOut, GotoIn, MemberIn, MemberOut, MessageOut,
    ProjectCreate, ProjectOut, ProjectSummary, StageOut, SubstepOut, SourceIn, ChangeRequest,
)
from app.stages import STAGE_KEYS, STAGES, first_substep


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title=PRODUCT_SLUG, lifespan=lifespan)


@app.exception_handler(ConflictError)
async def conflict_handler(request, error):
    return JSONResponse(status_code=409, content={"detail": str(error)})


@app.exception_handler(ArtifactError)
async def artifact_handler(request, error):
    return JSONResponse(status_code=422, content={"detail": str(error)})


@app.exception_handler(LLMError)
async def llm_handler(request, error):
    return JSONResponse(status_code=503, content={"detail": str(error)})


def get_session():
    with Session(engine) as session:
        yield session


def get_project(project_id: int, session: Session = Depends(get_session)) -> Project:
    project = session.get(Project, project_id)
    if project is None:
        raise HTTPException(404, "Проект не найден")
    return project


def project_out(session: Session, project: Project) -> ProjectOut:
    members = session.exec(select(Member).where(Member.project_id == project.id)).all()
    current = STAGE_KEYS.index(project.stage)
    furthest = STAGE_KEYS.index(project.furthest_stage)

    def status(i: int) -> str:
        if i == current:
            return "current"
        # «done» — этап уже открыт и к нему можно вернуться
        return "done" if i <= furthest else "todo"

    return ProjectOut(
        id=project.id,
        name=project.name,
        stage=project.stage,
        substep=project.substep,
        members=[MemberOut(id=m.id, name=m.name, role=m.role) for m in members],
        stages=[
            StageOut(
                key=s.key, title=s.title, status=status(i),
                substeps=[SubstepOut(key=k, title=t) for k, t in s.substeps],
            )
            for i, s in enumerate(STAGES)
        ],
        artifacts=orchestrator.get_artifacts(session, project.id),
    )


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/projects", response_model=list[ProjectSummary])
def list_projects(session: Session = Depends(get_session)):
    projects = session.exec(select(Project).order_by(Project.id.desc())).all()
    members = session.exec(select(Member)).all()
    counts: dict[int, int] = {}
    for m in members:
        counts[m.project_id] = counts.get(m.project_id, 0) + 1
    return [
        ProjectSummary(
            id=p.id,
            name=p.name,
            stage=p.stage,
            substep=p.substep,
            members_count=counts.get(p.id, 0),
        )
        for p in projects
    ]


@app.post("/projects", response_model=ProjectOut)
def create_project(body: ProjectCreate, session: Session = Depends(get_session)):
    project = Project(name=body.name, stage=STAGE_KEYS[0], substep=first_substep(STAGE_KEYS[0]))
    session.add(project)
    session.flush()
    session.add(ProjectVersion(project_id=project.id))
    for m in body.members:
        session.add(Member(project_id=project.id, name=m.name, role=m.role))
    session.commit()
    session.refresh(project)
    return project_out(session, project)


@app.get("/projects/{project_id}", response_model=ProjectOut)
def read_project(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    return project_out(session, project)


@app.put("/projects/{project_id}/members", response_model=ProjectOut)
def update_members(
    members: list[MemberIn],
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    bump(session, project.id, revision(session, project.id))
    existing = session.exec(select(Member).where(Member.project_id == project.id)).all()
    for row in existing:
        session.delete(row)
    for m in members:
        name = m.name.strip()
        if not name:
            raise HTTPException(422, "Имя участника не может быть пустым")
        session.add(Member(project_id=project.id, name=name, role=m.role.strip()))
    session.commit()
    session.refresh(project)
    return project_out(session, project)


@app.post("/projects/{project_id}/chat", response_model=ChatOut)
def chat(body: ChatIn, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    try:
        return orchestrator.handle_chat(session, project, body)
    except LLMError as e:
        raise HTTPException(503, str(e))


@app.get("/projects/{project_id}/messages", response_model=list[MessageOut])
def messages(
    stage: str,
    substep: str | None = None,
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    return [
        MessageOut(id=m.id, stage=m.stage, substep=m.substep, role=m.role, content=m.content, hint_level=m.hint_level)
        for m in orchestrator.get_history(session, project.id, stage, substep)
    ]


def check_artifact_type(type_: str) -> None:
    if type_ not in ARTIFACT_SCHEMAS:
        raise HTTPException(404, f"Неизвестный тип артефакта: {type_}")


@app.get("/projects/{project_id}/artifacts/{type_}")
def read_artifact(type_: str, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    check_artifact_type(type_)
    return orchestrator.get_artifacts(session, project.id).get(type_) or ARTIFACT_SCHEMAS[type_]().model_dump()


@app.put("/projects/{project_id}/artifacts/{type_}")
def update_artifact(
    type_: str, data: dict, project: Project = Depends(get_project), session: Session = Depends(get_session)
):
    check_artifact_type(type_)
    try:
        current = orchestrator.get_artifacts(session, project.id).get(type_, {})
        validated = update(type_, current, data)
        if type_ == "goals":
            validated = change_sets.reset_goal_scores(validated, current)
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False))
    bump(session, project.id, revision(session, project.id))
    orchestrator.save_artifact(session, project.id, type_, validated)
    session.commit()
    return validated


@app.post("/projects/{project_id}/stage/next", response_model=ProjectOut)
def stage_next(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    if not orchestrator.go_next(project):
        raise HTTPException(400, "Это последний этап")
    bump(session, project.id, revision(session, project.id))
    session.add(project)
    session.commit()
    return project_out(session, project)


@app.post("/projects/{project_id}/stage/goto", response_model=ProjectOut)
def stage_goto(body: GotoIn, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    if not orchestrator.go_to(project, body.stage, body.substep):
        raise HTTPException(400, "К этому этапу или подшагу ещё нельзя перейти")
    bump(session, project.id, revision(session, project.id))
    session.add(project)
    session.commit()
    return project_out(session, project)


@app.get("/projects/{project_id}/sources")
def list_sources(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    return session.exec(select(ResearchSource).where(ResearchSource.project_id == project.id).order_by(ResearchSource.id)).all()


@app.post("/projects/{project_id}/sources")
def add_source(body: SourceIn, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    if not body.text.strip() or not body.title.strip():
        raise HTTPException(422, "Название и текст источника не могут быть пустыми")
    bump(session, project.id, revision(session, project.id))
    source = ResearchSource(project_id=project.id, **body.model_dump())
    session.add(source)
    session.commit()
    session.refresh(source)
    return source


@app.get("/projects/{project_id}/changes")
def list_changes(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    return session.exec(select(ChangeSet).where(ChangeSet.project_id == project.id).order_by(ChangeSet.id.desc())).all()


@app.post("/projects/{project_id}/changes")
def propose_changes(body: ChangeRequest, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    return change_sets.propose(session, project.id, body.message, body.source_ids)


@app.post("/projects/{project_id}/changes/{change_id}/{action}")
def change_action(change_id: int, action: str, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    change = session.get(ChangeSet, change_id)
    if not change or change.project_id != project.id:
        raise HTTPException(404, "Предложение не найдено")
    handler = {"apply": change_sets.apply, "reject": change_sets.reject, "undo": change_sets.undo}.get(action)
    if not handler:
        raise HTTPException(404, "Неизвестное действие")
    return handler(session, change)
