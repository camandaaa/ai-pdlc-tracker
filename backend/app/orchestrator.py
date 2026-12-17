"""Этапы и подшаги, сборка контекста проекта, выбор агента."""

from sqlmodel import Session, select

from app import metrics as team_metrics
from app.agents import get_agent
from app.agents.base import ProjectContext
from app.models import Artifact, Member, Message, Project, ResearchSource, now
from app.artifacts import normalize, usm_story_ids
from app.revisions import bump, revision
from app.schemas import ChatIn, ChatOut
from app.stages import CEREMONIES, STAGE_KEYS, first_substep, get_stage, next_position


def get_artifacts(session: Session, project_id: int) -> dict[str, dict]:
    rows = session.exec(select(Artifact).where(Artifact.project_id == project_id)).all()
    return {a.type: normalize(a.type, a.data) for a in rows}


def _reconcile_links(session: Session, project_id: int, type_: str, data: dict) -> None:
    """Keep cross-artifact references consistent in the same DB transaction."""
    if type_ == "usm":
        valid_stories = usm_story_ids(data)
        backlog_row = session.exec(
            select(Artifact).where(Artifact.project_id == project_id, Artifact.type == "backlog")
        ).first()
        if backlog_row is None:
            return
        backlog = normalize("backlog", backlog_row.data)
        changed = False
        for item in backlog["items"]:
            sid = item.get("story_id")
            if sid and sid not in valid_stories:
                item["story_id"] = None
                changed = True
        if changed:
            backlog_row.data = backlog
            backlog_row.updated_at = now()
            session.add(backlog_row)
    elif type_ == "backlog":
        active_ids = {
            item["id"]
            for item in data.get("items", [])
            if item.get("id") and item.get("priority") != "wont"
        }
        sprint_row = session.exec(
            select(Artifact).where(Artifact.project_id == project_id, Artifact.type == "sprint")
        ).first()
        if sprint_row is None:
            return
        sprint = normalize("sprint", sprint_row.data)
        cleaned = [iid for iid in sprint["item_ids"] if iid in active_ids]
        if cleaned != sprint["item_ids"]:
            sprint["item_ids"] = cleaned
            sprint_row.data = sprint
            sprint_row.updated_at = now()
            session.add(sprint_row)


def save_artifact(session: Session, project_id: int, type_: str, data: dict) -> None:
    row = session.exec(
        select(Artifact).where(Artifact.project_id == project_id, Artifact.type == type_)
    ).first()
    old_data = row.data if row is not None else None
    if row is None:
        row = Artifact(project_id=project_id, type=type_)
    if type_ == "backlog":
        team_metrics.record_backlog_status_events(session, project_id, old_data, data)
    row.data = data
    row.updated_at = now()
    session.add(row)
    _reconcile_links(session, project_id, type_, data)


def get_history(session: Session, project_id: int, stage: str, substep: str | None) -> list[Message]:
    query = (
        select(Message)
        .where(Message.project_id == project_id, Message.stage == stage, Message.substep == substep)
        .order_by(Message.id)
    )
    return list(session.exec(query).all())


def build_context(
    session: Session,
    project: Project,
    history: list[Message],
    include_metrics: bool = False,
) -> ProjectContext:
    members = session.exec(select(Member).where(Member.project_id == project.id)).all()
    last_hint = next((m.hint_level for m in reversed(history) if m.role == "assistant"), 0)
    artifacts = get_artifacts(session, project.id)
    computed = team_metrics.compute_project_metrics(session, project.id, artifacts) if include_metrics else None
    return ProjectContext(
        project_name=project.name,
        members=[{"name": m.name, "role": m.role} for m in members],
        artifacts=artifacts,
        history=[{"role": m.role, "content": m.content} for m in history],
        hint_level=last_hint,
        sources=[{ "id": s.id, "title": s.title, "text": s.text, "kind": s.kind } for s in session.exec(select(ResearchSource).where(ResearchSource.project_id == project.id)).all()],
        metrics=computed,
    )


def handle_chat(session: Session, project: Project, body: ChatIn) -> ChatOut:
    # Церемонии — отдельные чаты вне этапов (поддерживают отдельные встречи через substep='s<id>')
    stage = body.ceremony or project.stage
    if body.ceremony:
        substep = f"s{body.session_id}" if body.session_id is not None else None
    else:
        substep = project.substep

    agent = get_agent(stage, substep)
    if agent is None:
        title = CEREMONIES[stage] if body.ceremony else get_stage(stage).title
        return ChatOut(reply=f"«{title}» пока в разработке.", stage=stage, substep=substep)

    expected = revision(session, project.id)
    history = get_history(session, project.id, stage, substep)
    ctx = build_context(session, project, history, include_metrics=bool(body.ceremony))
    result = agent.run(ctx, body.message, body.mode)  # LLMError уходит наверх, ничего не сохранив

    if not body.ceremony:
        bump(session, project.id, expected)
    session.add(Message(project_id=project.id, stage=stage, substep=substep, role="user", content=body.message))
    session.add(
        Message(
            project_id=project.id, stage=stage, substep=substep,
            role="assistant", content=result.reply, hint_level=result.hint_level,
        )
    )
    if result.artifact is not None:
        save_artifact(session, project.id, agent.artifact_type, result.artifact)
    session.commit()

    return ChatOut(
        reply=result.reply,
        stage=stage,
        substep=substep,
        artifact=result.artifact,
        ready_for_next=result.ready_for_next,
        hint_level=result.hint_level,
    )


def go_next(project: Project) -> bool:
    """Следующий подшаг или этап. False — проект уже на последнем этапе."""
    nxt = next_position(project.stage, project.substep)
    if nxt is None:
        return False
    project.stage, project.substep = nxt
    if STAGE_KEYS.index(project.stage) > STAGE_KEYS.index(project.furthest_stage):
        project.furthest_stage = project.stage
    return True


def go_to(project: Project, stage: str, substep: str | None = None) -> bool:
    """Вернуться к пройденному этапу или переключить подшаг внутри открытого этапа. False — этап ещё не открыт."""
    if stage not in STAGE_KEYS or STAGE_KEYS.index(stage) > STAGE_KEYS.index(project.furthest_stage):
        return False
    valid_substeps = [k for k, _ in get_stage(stage).substeps]
    if substep is not None:
        if substep not in valid_substeps:
            return False
        target_substep: str | None = substep
    else:
        target_substep = first_substep(stage)
    project.stage = stage
    project.substep = target_substep
    return True
