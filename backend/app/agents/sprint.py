from app import llm
from app.agents.base import BaseAgent


class SprintAgent(BaseAgent):
    stage = "sprint"
    prompt_file = "sprint.md"
    knowledge_files = ["08-sprint-planning.md", "09-agentic-dev.md"]

    def parse(self, data, ctx):
        result = super().parse(data, ctx)
        if result.artifact is not None:
            backlog_items = ctx.artifacts.get("backlog", {}).get("items", [])
            by_id = {item["id"]: item for item in backlog_items if item.get("id")}
            for item_id in result.artifact.get("item_ids", []):
                item = by_id.get(item_id)
                if item is None:
                    raise llm.LLMError(
                        f"Задача «{item_id}» не найдена в бэклоге. В спринт можно включать только существующие задачи бэклога; предыдущие данные сохранены."
                    )
                if item.get("priority") == "wont":
                    raise llm.LLMError(
                        f"Задача «{item_id}» имеет приоритет wont и не должна попадать в спринт. Предыдущие данные сохранены."
                    )
            result.ready_for_next = result.ready_for_next and self.meets_criteria(result.artifact)
        return result

    def meets_criteria(self, artifact: dict) -> bool:
        return bool(str(artifact.get("goal", "")).strip()) and bool(artifact.get("item_ids"))
