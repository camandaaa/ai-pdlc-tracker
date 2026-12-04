"""Реестр агентов: (этап или церемония, подшаг) -> агент."""

from app.agents.base import BaseAgent
from app.agents.goals import GoalsAgent
from app.agents.ikr import IkrAgent
from app.agents.planning import PlanningAgent
from app.agents.research import ResearchAgent

AGENTS: dict[tuple[str, str | None], BaseAgent] = {
    ("ikr", None): IkrAgent(),
    ("goals", None): GoalsAgent(),
    ("canvas", None): PlanningAgent("canvas"),
    ("backlog", None): PlanningAgent("backlog"),
    **{("research", step): ResearchAgent(step)
       for step in ("plan", "questions", "respondent", "synthesis")},
}


def get_agent(stage: str, substep: str | None) -> BaseAgent | None:
    return AGENTS.get((stage, substep)) or AGENTS.get((stage, None))
