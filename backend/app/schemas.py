"""Схемы артефактов и API. Менять только по согласованию Никиты и Паши."""

from typing import Literal

from pydantic import BaseModel, Field, ConfigDict, StrictBool

Mode = Literal["teach", "fast"]
Ceremony = Literal["daily", "demo", "retro"]


# ---------- Артефакты ----------

class ArtifactModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

class IkrArtifact(ArtifactModel):
    problem: str = ""
    ikr: str = ""
    idea: str = ""


class GoalCriteria(ArtifactModel):
    specific: bool = False
    measurable: bool = False
    achievable: bool = False
    relevant: bool = False
    time_bound: bool = False
    evaluated: bool = False
    reviewed: bool = False


class CriterionAssessment(ArtifactModel):
    status: Literal["pass", "missing", "unknown"] = "unknown"
    evidence: str = ""
    reason: str = ""


class Goal(ArtifactModel):
    id: str = ""
    text: str
    criteria: GoalCriteria = Field(default_factory=GoalCriteria)
    comment: str = ""
    assessment: dict[str, CriterionAssessment] = Field(default_factory=dict)


class GoalsArtifact(ArtifactModel):
    goals: list[Goal] = Field(default_factory=list)


class CanvasArtifact(ArtifactModel):
    problem: str = ""
    audience: str = ""
    solution: str = ""
    value: str = ""
    alternatives: str = ""
    metrics: str = ""
    risks: str = ""


class Hypothesis(ArtifactModel):
    text: str
    status: Literal["open", "confirmed", "rejected"] = "open"


class InterviewQuestion(ArtifactModel):
    text: str
    issue: str | None = None


class Persona(ArtifactModel):
    name: str = ""
    description: str = ""


class Insight(ArtifactModel):
    source_id: int | None = None
    quote: str = ""
    text: str
    source: str = ""
    canvas_change: str = ""


class ResearchArtifact(ArtifactModel):
    method: str = ""
    deadline: str = ""
    owner: str = ""
    decision_rule: str = ""
    hypotheses: list[Hypothesis] = Field(default_factory=list)
    respondents: str = ""
    questions: list[InterviewQuestion] = Field(default_factory=list)
    persona: Persona = Field(default_factory=Persona)
    insights: list[Insight] = Field(default_factory=list)


class Story(ArtifactModel):
    id: str
    title: str
    release: int = 1


class StoryStep(ArtifactModel):
    id: str
    title: str
    stories: list[Story] = Field(default_factory=list)


class Activity(ArtifactModel):
    id: str
    title: str
    steps: list[StoryStep] = Field(default_factory=list)


class UsmArtifact(ArtifactModel):
    activities: list[Activity] = Field(default_factory=list)
    mvp_release: int = 1


class DodChecks(ArtifactModel):
    diff_reviewed: bool = False
    tests_run: bool = False
    manual_check: bool = False
    no_secrets: bool = False


class BacklogItem(ArtifactModel):
    user_story: str = ""
    acceptance_criteria: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    assignee_id: int | None = None
    dod_checks: DodChecks = Field(default_factory=DodChecks)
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


class BacklogArtifact(ArtifactModel):
    items: list[BacklogItem] = Field(default_factory=list)


class SprintArtifact(ArtifactModel):
    start_date: str = ""
    end_date: str = ""
    capacity_hours: int | None = None
    capacity_notes: str = ""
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
    id: int | None = None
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
    session_id: int | None = None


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


class ProjectSummary(BaseModel):
    id: int
    name: str
    stage: str
    substep: str | None
    members_count: int = 0


class GotoIn(BaseModel):
    stage: str
    substep: str | None = None


class AgentEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reply: str = Field(min_length=1)
    artifact: dict | None = None
    ready_for_next: StrictBool = False
    hint_level: int = Field(default=0, ge=0, le=3, strict=True)


class SourceIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=30000)
    kind: Literal["real", "simulation"] = "real"


class ChangeRequest(BaseModel):
    message: str = Field(min_length=1, max_length=5000)
    source_ids: list[int] = Field(min_length=1, max_length=10)


class SprintCloseIn(BaseModel):
    estimate_unit: str = Field(default="", max_length=20)
    carry_over_unfinished: bool = False


class RetroActionIn(BaseModel):
    action: str = Field(min_length=1, max_length=500)
    owner: str = Field(default="", max_length=120)
    due_date: str = Field(default="", max_length=60)
    effect_signal: str = Field(default="", max_length=300)
    sprint_number: int | None = None


class RetroActionPatch(BaseModel):
    status: Literal["open", "done", "dropped"] | None = None
    outcome_note: str | None = Field(default=None, max_length=500)
    owner: str | None = Field(default=None, max_length=120)
    due_date: str | None = Field(default=None, max_length=60)
    effect_signal: str | None = Field(default=None, max_length=300)


class CeremonySessionIn(BaseModel):
    title: str = Field(default="", max_length=120)
