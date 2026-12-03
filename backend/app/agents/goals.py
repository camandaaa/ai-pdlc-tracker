from app.agents.base import BaseAgent
from app.schemas import GoalCriteria

CRITERIA = list(GoalCriteria.model_fields)
MIN_GOALS = 2


class GoalsAgent(BaseAgent):
    stage = "goals"
    prompt_file = "goals.md"
    knowledge_files = ["smarter.md"]

    def meets_criteria(self, artifact: dict) -> bool:
        goals = artifact.get("goals") or []
        return len(goals) >= MIN_GOALS and all(
            all(goal.get("criteria", {}).get(c) for c in CRITERIA) for goal in goals
        )
