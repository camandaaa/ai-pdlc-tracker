from app.agents.base import BaseAgent


class PlanningAgent(BaseAgent):
    def __init__(self, stage: str):
        self.stage = stage
        self.prompt_file = f"{stage}.md"
        self.knowledge_files = [{"canvas": "05-canvas.md", "backlog": "07-backlog.md"}[stage]]
        super().__init__()

    def meets_criteria(self, artifact):
        if self.stage == "canvas":
            return all(artifact.get(k, "").strip() for k in ("problem", "audience", "solution", "value"))
        return bool(artifact.get("items"))
