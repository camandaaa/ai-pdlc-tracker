from datetime import datetime, timezone
from typing import Any

from sqlmodel import JSON, Column, Field, SQLModel, create_engine

from app.config import settings


def now() -> datetime:
    return datetime.now(timezone.utc)


class Project(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    stage: str = "ikr"
    substep: str | None = None
    furthest_stage: str = "ikr"  # самый дальний этап, до которого дошли
    created_at: datetime = Field(default_factory=now)


class Member(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    name: str
    role: str = ""


class Artifact(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    type: str = Field(index=True)  # ikr | goals | canvas | research | usm | backlog | sprint
    data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    updated_at: datetime = Field(default_factory=now)


class Message(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    stage: str = Field(index=True)  # этап или церемония (daily | demo | retro)
    substep: str | None = None
    role: str  # user | assistant
    content: str
    hint_level: int = 0
    created_at: datetime = Field(default_factory=now)


class ProjectVersion(SQLModel, table=True):
    project_id: int = Field(primary_key=True, foreign_key="project.id")
    revision: int = 0


class ResearchSource(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    title: str
    text: str
    kind: str = "real"
    created_at: datetime = Field(default_factory=now)


class ChangeSet(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    base_revision: int
    applied_revision: int | None = None
    status: str = "pending"
    summary: str
    changes: list[dict] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=now)


class TaskStatusEvent(SQLModel, table=True):
    """История переходов статусов задач бэклога для честных burndown и cycle time."""

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    item_id: str = Field(index=True)
    from_status: str | None = None
    to_status: str
    created_at: datetime = Field(default_factory=now, index=True)


class SprintRecord(SQLModel, table=True):
    """Архив завершённого спринта для расчёта реального velocity между спринтами."""

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    number: int
    goal: str = ""
    estimate_unit: str = ""
    planned_count: int = 0
    completed_count: int = 0
    planned_estimate: int | None = None
    completed_estimate: int | None = None
    human_completed: int = 0
    agent_completed: int = 0
    item_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    completed_item_ids: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    started_at: datetime = Field(default_factory=now)
    closed_at: datetime = Field(default_factory=now)


class RetroActionItem(SQLModel, table=True):
    """Сохранённые улучшения процесса с Retro для проверки на следующей ретроспективе."""

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    sprint_number: int = 1
    action: str
    owner: str = ""
    due_date: str = ""
    effect_signal: str = ""
    status: str = "open"  # open | done | dropped
    outcome_note: str = ""
    created_at: datetime = Field(default_factory=now)


class CeremonySession(SQLModel, table=True):
    """Отдельная встреча Daily / Demo / Retro (привязывается через Message.substep='s<id>')."""

    id: int | None = Field(default=None, primary_key=True)
    project_id: int = Field(foreign_key="project.id", index=True)
    ceremony: str = Field(index=True)  # daily | demo | retro
    title: str
    created_at: datetime = Field(default_factory=now)


engine = create_engine(settings.database_url, connect_args={"check_same_thread": False})


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
    # Additive migration: preserve existing project and artifact tables.
    from sqlmodel import Session, select
    with Session(engine) as session:
        for project_id in session.exec(select(Project.id)).all():
            if session.get(ProjectVersion, project_id) is None:
                session.add(ProjectVersion(project_id=project_id))
        session.commit()
