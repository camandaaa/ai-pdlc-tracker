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


engine = create_engine(settings.database_url, connect_args={"check_same_thread": False})


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
