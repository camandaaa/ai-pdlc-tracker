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
