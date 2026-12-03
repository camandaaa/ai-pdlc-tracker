from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from pydantic import ValidationError
from sqlmodel import Session, select

from app import orchestrator
from app.config import PRODUCT_SLUG
from app.llm import LLMError
from app.models import Member, Project, engine, init_db
from app.schemas import (
    ARTIFACT_SCHEMAS, ChatIn, ChatOut, GotoIn, MemberOut, MessageOut,
    ProjectCreate, ProjectOut, StageOut, SubstepOut,
)
from app.stages import STAGE_KEYS, STAGES, first_substep


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title=PRODUCT_SLUG, lifespan=lifespan)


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


@app.post("/projects", response_model=ProjectOut)
def create_project(body: ProjectCreate, session: Session = Depends(get_session)):
    project = Project(name=body.name, stage=STAGE_KEYS[0], substep=first_substep(STAGE_KEYS[0]))
    session.add(project)
    session.flush()
    for m in body.members:
        session.add(Member(project_id=project.id, name=m.name, role=m.role))
    session.commit()
    session.refresh(project)
    return project_out(session, project)


@app.get("/projects/{project_id}", response_model=ProjectOut)
def read_project(project: Project = Depends(get_project), session: Session = Depends(get_session)):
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
        validated = ARTIFACT_SCHEMAS[type_].model_validate(data).model_dump()
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False))
    orchestrator.save_artifact(session, project.id, type_, validated)
    session.commit()
    return validated


@app.post("/projects/{project_id}/stage/next", response_model=ProjectOut)
def stage_next(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    if not orchestrator.go_next(project):
        raise HTTPException(400, "Это последний этап")
    session.add(project)
    session.commit()
    return project_out(session, project)


@app.post("/projects/{project_id}/stage/goto", response_model=ProjectOut)
def stage_goto(body: GotoIn, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    if not orchestrator.go_to(project, body.stage):
        raise HTTPException(400, "К этому этапу ещё нельзя перейти")
    session.add(project)
    session.commit()
    return project_out(session, project)
