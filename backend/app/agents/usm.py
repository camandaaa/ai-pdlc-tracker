from app.agents.base import BaseAgent


class UsmAgent(BaseAgent):
    stage = "usm"
    prompt_file = "usm.md"
    knowledge_files = ["06-user-story-map.md"]

    def meets_criteria(self, artifact: dict) -> bool:
        activities = artifact.get("activities") or []
        mvp_release = artifact.get("mvp_release", 1)
        if mvp_release < 1 or not activities:
            return False
        steps = [step for activity in activities for step in (activity.get("steps") or [])]
        if len(steps) < 2:
            return False
        # Сквозной MVP-срез: у каждого шага есть хотя бы одна история в релизе <= mvp_release
        return all(
            any(story.get("release", 1) <= mvp_release for story in (step.get("stories") or []))
            for step in steps
        )
