"""Схемы артефактов и API. Менять только по согласованию Никиты и Паши."""

from typing import Literal

from pydantic import BaseModel, Field

Mode = Literal["teach", "fast"]
Ceremony = Literal["daily", "demo", "retro"]


# ---------- Артефакты ----------

class IkrArtifact(BaseModel):
    problem: str = ""
    ikr: str = ""
    idea: str = ""


class GoalCriteria(BaseModel):
    specific: bool = False
    measurable: bool = False
    achievable: bool = False
    relevant: bool = False
    time_bound: bool = False
    evaluated: bool = False
    reviewed: bool = False


class Goal(BaseModel):
    text: str
    criteria: GoalCriteria = Field(default_factory=GoalCriteria)
    comment: str = ""


class GoalsArtifact(BaseModel):
    goals: list[Goal] = Field(default_factory=list)


class CanvasArtifact(BaseModel):
    problem: str = ""
    audience: str = ""
    solution: str = ""
    value: str = ""
    alternatives: str = ""
    metrics: str = ""
    risks: str = ""


class Hypothesis(BaseModel):
    text: str
    status: Literal["open", "confirmed", "rejected"] = "open"


class InterviewQuestion(BaseModel):
    text: str
    issue: str | None = None


class Persona(BaseModel):
    name: str = ""
    description: str = ""


class Insight(BaseModel):
    text: str
    source: str = ""
    canvas_change: str = ""


class ResearchArtifact(BaseModel):
    hypotheses: list[Hypothesis] = Field(default_factory=list)
    respondents: str = ""
    questions: list[InterviewQuestion] = Field(default_factory=list)
    persona: Persona = Field(default_factory=Persona)
    insights: list[Insight] = Field(default_factory=list)


class Story(BaseModel):
    id: str
    title: str
    release: int = 1


class StoryStep(BaseModel):
    id: str
    title: str
    stories: list[Story] = Field(default_factory=list)


class Activity(BaseModel):
    id: str
    title: str
    steps: list[StoryStep] = Field(default_factory=list)


class UsmArtifact(BaseModel):
    activities: list[Activity] = Field(default_factory=list)
    mvp_release: int = 1


class BacklogItem(BaseModel):
    id: str
    title: str
    story_id: str | None = None
    priority: Literal["must", "should", "could", "wont"] = "should"
    priority_reason: str = ""
    estimate: int | None = None
    assignee: str = ""
    executor: Literal["human", "agent"] = "human"
    executor_reason: str = ""
    status: Literal["todo", "doing", "done"] = "todo"


class BacklogArtifact(BaseModel):
    items: list[BacklogItem] = Field(default_factory=list)


class SprintArtifact(BaseModel):
    goal: str = ""
    item_ids: list[str] = Field(default_factory=list)


ARTIFACT_SCHEMAS: dict[str, type[BaseModel]] = {
    "ikr": IkrArtifact,
    "goals": GoalsArtifact,
    "canvas": CanvasArtifact,
    "research": ResearchArtifact,
    "usm": UsmArtifact,
    "backlog": BacklogArtifact,
    "sprint": SprintArtifact,
}


# ---------- API ----------

class MemberIn(BaseModel):
    name: str = Field(min_length=1)
    role: str = ""


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1)
    members: list[MemberIn] = Field(default_factory=list)


class MemberOut(BaseModel):
    id: int
    name: str
    role: str


class SubstepOut(BaseModel):
    key: str
    title: str


class StageOut(BaseModel):
    key: str
    title: str
    status: Literal["done", "current", "todo"]
    substeps: list[SubstepOut] = Field(default_factory=list)


class ProjectOut(BaseModel):
    id: int
    name: str
    stage: str
    substep: str | None
    members: list[MemberOut]
    stages: list[StageOut]
    artifacts: dict[str, dict]


class ChatIn(BaseModel):
    message: str = Field(min_length=1)
    mode: Mode = "teach"
    ceremony: Ceremony | None = None


class ChatOut(BaseModel):
    reply: str
    stage: str
    substep: str | None
    artifact: dict | None = None
    ready_for_next: bool = False
    hint_level: int = 0


class MessageOut(BaseModel):
    id: int
    stage: str
    substep: str | None
    role: str
    content: str
    hint_level: int


class GotoIn(BaseModel):
    stage: str
