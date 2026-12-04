from app.agents.base import BaseAgent


class IkrAgent(BaseAgent):
    stage = "ikr"
    prompt_file = "ikr.md"
    knowledge_files = ["01-ikr-idea.md"]

    def meets_criteria(self, artifact: dict) -> bool:
        return all(str(artifact.get(field, "")).strip() for field in ("problem", "ikr", "idea"))
