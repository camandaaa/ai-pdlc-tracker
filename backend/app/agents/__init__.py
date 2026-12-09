"""Реестр агентов: (этап или церемония, подшаг) -> агент."""

from app.agents.base import BaseAgent
from app.agents.ceremony import CeremonyAgent
from app.agents.goals import GoalsAgent
from app.agents.ikr import IkrAgent
from app.agents.planning import PlanningAgent
from app.agents.research import ResearchAgent
from app.agents.sprint import SprintAgent
from app.agents.usm import UsmAgent

AGENTS: dict[tuple[str, str | None], BaseAgent] = {
    ("ikr", None): IkrAgent(),
    ("goals", None): GoalsAgent(),
    ("canvas", None): PlanningAgent("canvas"),
    ("usm", None): UsmAgent(),
    ("backlog", None): PlanningAgent("backlog"),
    ("sprint", None): SprintAgent(),
    **{("research", step): ResearchAgent(step)
       for step in ("plan", "questions", "respondent", "synthesis")},
    **{(ceremony, None): CeremonyAgent(ceremony)
       for ceremony in ("daily", "demo", "retro")},
}


def get_agent(stage: str, substep: str | None) -> BaseAgent | None:
    return AGENTS.get((stage, substep)) or AGENTS.get((stage, None))
