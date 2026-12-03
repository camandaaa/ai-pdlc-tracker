"""Реестр агентов: (этап или церемония, подшаг) -> агент. Новый агент — одна строка здесь."""

from app.agents.base import BaseAgent
from app.agents.ikr import IkrAgent

AGENTS: dict[tuple[str, str | None], BaseAgent] = {
    ("ikr", None): IkrAgent(),
}


def get_agent(stage: str, substep: str | None) -> BaseAgent | None:
    return AGENTS.get((stage, substep)) or AGENTS.get((stage, None))
