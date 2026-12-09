from app import llm
from app.agents.base import BaseAgent


class ResearchAgent(BaseAgent):
    stage = "research"
    artifact_type = "research"
    knowledge_files = ["02-research-plan.md", "03-interviews.md"]

    def __init__(self, substep: str):
        self.substep = substep
        self.prompt_file = f"research_{substep}.md"
        super().__init__()

    def parse(self, data, ctx):
        result = super().parse(data, ctx)
        if result.artifact is None:
            return result
        sources = {s["id"]: s for s in ctx.sources if s["kind"] == "real"}
        old = ctx.artifacts.get("research", {})
        if self.substep == "respondent":
            # Simulated answers must never enter real research results.
            result.artifact = None
            result.ready_for_next = False
            return result
        for insight in result.artifact.get("insights", []):
            if insight in old.get("insights", []):
                continue
            source = sources.get(insight.get("source_id"))
            quote = insight.get("quote", "")
            if not source or not quote.strip() or quote not in source["text"]:
                raise llm.LLMError("Вывод должен содержать точную цитату из добавленного реального интервью. Данные не изменены.")
        # Hypothesis verdicts require an explicit human decision via artifact editor.
        previous = {h["text"]: h["status"] for h in old.get("hypotheses", [])}
        for hypothesis in result.artifact.get("hypotheses", []):
            hypothesis["status"] = previous.get(hypothesis["text"], "open")
        return result

    def meets_criteria(self, artifact):
        if self.substep == "plan":
            persona = artifact.get("persona") or {}
            has_persona = bool(str(persona.get("name", "")).strip() or str(persona.get("description", "")).strip())
            return bool(artifact.get("hypotheses") and artifact.get("respondents", "").strip() and has_persona)
        if self.substep == "questions":
            return bool(artifact.get("questions")) and all(not q.get("issue") for q in artifact["questions"])
        if self.substep == "synthesis":
            return bool(artifact.get("insights"))
        return False
