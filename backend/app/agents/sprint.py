from app import llm
from app.agents.base import BaseAgent
from app.artifacts import ArtifactError, validate_sprint_against_backlog


class SprintAgent(BaseAgent):
    stage = "sprint"
    prompt_file = "sprint.md"
    knowledge_files = ["08-sprint-planning.md", "09-agentic-dev.md"]

    def parse(self, data, ctx):
        result = super().parse(data, ctx)
        if result.artifact is not None:
            try:
                validate_sprint_against_backlog(
                    result.artifact,
                    ctx.artifacts.get("backlog"),
                    ctx.artifacts.get("sprint"),
                )
            except ArtifactError as err:
                raise llm.LLMError(f"{err} Предыдущие данные сохранены.") from err
            result.ready_for_next = result.ready_for_next and self.meets_criteria(result.artifact)
        return result

    def meets_criteria(self, artifact: dict) -> bool:
        return bool(str(artifact.get("goal", "")).strip()) and bool(artifact.get("item_ids"))
