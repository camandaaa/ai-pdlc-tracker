from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from pydantic import ValidationError
from sqlmodel import Session, select

from app import orchestrator, change_sets, metrics as team_metrics
from app.artifacts import (
    ArtifactError,
    is_operational_backlog_update,
    update,
    validate_sprint_against_backlog,
)
from app.revisions import bump, revision, ConflictError
from fastapi.responses import JSONResponse
from app.config import PRODUCT_SLUG
from app.llm import LLMError
from app.models import (
    CeremonySession,
    ChangeSet,
    Member,
    Project,
    ProjectVersion,
    ResearchSource,
    RetroActionItem,
    SprintRecord,
    engine,
    init_db,
    now,
)
from app.schemas import (
    ARTIFACT_SCHEMAS,
    CeremonySessionIn,
    ChangeRequest,
    ChatIn,
    ChatOut,
    GotoIn,
    MemberIn,
    MemberOut,
    MessageOut,
    ProjectCreate,
    ProjectOut,
    ProjectSummary,
    RetroActionIn,
    RetroActionPatch,
    SourceIn,
    SprintCloseIn,
    StageOut,
    SubstepOut,
)
from app.stages import CEREMONIES, STAGE_KEYS, STAGES, first_substep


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
    remaining = {m.id: m for m in existing}
    retained = {}
    for m in members:
        name = m.name.strip()
        if not name:
            raise HTTPException(422, "Имя участника не может быть пустым")
        if m.id is None:
            session.add(Member(project_id=project.id, name=name, role=m.role.strip()))
            continue
        row = remaining.pop(m.id, None)
        if row is None:
            raise HTTPException(422, "Неизвестный или повторяющийся ID участника")
        row.name, row.role = name, m.role.strip()
        retained[m.id] = name
    session.flush()
    for row in remaining.values():
        session.delete(row)

    backlog = orchestrator.get_artifacts(session, project.id).get("backlog")
    changed = False
    for item in (backlog or {}).get("items", []):
        owner = item.get("assignee_id")
        if owner in retained and item["assignee"] != retained[owner]:
            item["assignee"] = retained[owner]
            changed = True
        elif owner in remaining:
            item["assignee_id"] = None
            if item["status"] != "done":
                item["assignee"] = ""
            changed = True
    if changed:
        orchestrator.save_artifact(session, project.id, "backlog", backlog)
    session.commit()
    session.refresh(project)
    return project_out(session, project)


@app.post("/projects/{project_id}/chat", response_model=ChatOut)
def chat(body: ChatIn, project: Project = Depends(get_project), session: Session = Depends(get_session)):
    if body.session_id is not None:
        if not body.ceremony:
            raise HTTPException(422, "session_id используется только для церемоний")
        cs = session.get(CeremonySession, body.session_id)
        if not cs or cs.project_id != project.id or cs.ceremony != body.ceremony:
            raise HTTPException(404, "Встреча не найдена")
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
    all_artifacts = orchestrator.get_artifacts(session, project.id)
    current = all_artifacts.get(type_, {})
    try:
        validated = update(type_, current, data)
        if type_ == "goals":
            validated = change_sets.reset_goal_scores(validated, current)
        elif type_ == "sprint":
            validate_sprint_against_backlog(validated, all_artifacts.get("backlog"), current)
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False))
    operational = type_ == "sprint" or (type_ == "backlog" and is_operational_backlog_update(current, validated))
    if not operational:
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


@app.get("/projects/{project_id}/metrics")
def read_metrics(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    artifacts = orchestrator.get_artifacts(session, project.id)
    return team_metrics.compute_project_metrics(session, project.id, artifacts)


@app.post("/projects/{project_id}/sprints/close")
def close_sprint(
    body: SprintCloseIn,
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    artifacts = orchestrator.get_artifacts(session, project.id)
    sprint = artifacts.get("sprint", {})
    if not str(sprint.get("goal", "")).strip() and not sprint.get("item_ids"):
        raise HTTPException(400, "Текущий спринт пуст: нечего завершать")
    record, next_sprint = team_metrics.close_current_sprint(
        session,
        project.id,
        artifacts,
        estimate_unit=body.estimate_unit,
        carry_over_unfinished=body.carry_over_unfinished,
    )
    orchestrator.save_artifact(session, project.id, "sprint", next_sprint)
    session.commit()
    session.refresh(record)
    updated_artifacts = orchestrator.get_artifacts(session, project.id)
    return {
        "closed": record,
        "project": project_out(session, project),
        "metrics": team_metrics.compute_project_metrics(session, project.id, updated_artifacts),
    }


@app.get("/projects/{project_id}/retro-actions")
def list_retro_actions(project: Project = Depends(get_project), session: Session = Depends(get_session)):
    return session.exec(
        select(RetroActionItem)
        .where(RetroActionItem.project_id == project.id)
        .order_by(RetroActionItem.id.desc())
    ).all()


@app.post("/projects/{project_id}/retro-actions")
def add_retro_action(
    body: RetroActionIn,
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    action_text = body.action.strip()
    if not action_text:
        raise HTTPException(422, "Опишите конкретное улучшение процесса")
    sprint_num = body.sprint_number
    if sprint_num is None:
        last = session.exec(
            select(SprintRecord)
            .where(SprintRecord.project_id == project.id)
            .order_by(SprintRecord.number.desc())
        ).first()
        sprint_num = (last.number + 1) if last else 1
    item = RetroActionItem(
        project_id=project.id,
        sprint_number=sprint_num,
        action=action_text,
        owner=body.owner.strip(),
        due_date=body.due_date.strip(),
        effect_signal=body.effect_signal.strip(),
    )
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@app.patch("/projects/{project_id}/retro-actions/{action_id}")
def update_retro_action(
    action_id: int,
    body: RetroActionPatch,
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    item = session.get(RetroActionItem, action_id)
    if not item or item.project_id != project.id:
        raise HTTPException(404, "Улучшение Retro не найдено")
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(item, field, value.strip() if isinstance(value, str) else value)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@app.get("/projects/{project_id}/ceremonies/{ceremony}/sessions")
def list_ceremony_sessions(
    ceremony: str,
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    if ceremony not in CEREMONIES:
        raise HTTPException(404, f"Неизвестная церемония: {ceremony}")
    return session.exec(
        select(CeremonySession)
        .where(CeremonySession.project_id == project.id, CeremonySession.ceremony == ceremony)
        .order_by(CeremonySession.id.desc())
    ).all()


@app.post("/projects/{project_id}/ceremonies/{ceremony}/sessions")
def create_ceremony_session(
    ceremony: str,
    body: CeremonySessionIn,
    project: Project = Depends(get_project),
    session: Session = Depends(get_session),
):
    if ceremony not in CEREMONIES:
        raise HTTPException(404, f"Неизвестная церемония: {ceremony}")
    title = body.title.strip()
    if not title:
        last = session.exec(
            select(SprintRecord)
            .where(SprintRecord.project_id == project.id)
            .order_by(SprintRecord.number.desc())
        ).first()
        sprint_num = (last.number + 1) if last else 1
        title = f"{CEREMONIES[ceremony]} · {now().strftime('%d.%m')} (Спринт {sprint_num})"
    cs = CeremonySession(project_id=project.id, ceremony=ceremony, title=title)
    session.add(cs)
    session.commit()
    session.refresh(cs)
    return cs
