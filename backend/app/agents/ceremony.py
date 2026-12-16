"""Агент церемоний (Daily, Demo, Retro) с фактическим срезом прогресса команды."""

from app.agents.base import BaseAgent, ProjectContext


def format_team_metrics(ctx: ProjectContext) -> str:
    """Собрать только фактические показатели из артефактов, без домыслов."""
    backlog_items = ctx.artifacts.get("backlog", {}).get("items", [])
    by_id = {item["id"]: item for item in backlog_items if item.get("id")}
    sprint = ctx.artifacts.get("sprint", {})
    sprint_goal = str(sprint.get("goal", "")).strip()
    sprint_ids = sprint.get("item_ids", [])
    sprint_items = [by_id[i] for i in sprint_ids if i in by_id]

    if not sprint_items:
        return (
            "## Фактические метрики спринта и команды\n"
            f"- Цель спринта: {sprint_goal or 'не задана'}\n"
            f"- Задач в бэклоге: {len(backlog_items)}; задач в спринте: 0.\n"
            "- Данных по ходу спринта пока нет — не выдумывай статусы, оценки и тренды."
        )

    todo = sum(1 for i in sprint_items if i.get("status") == "todo")
    doing = sum(1 for i in sprint_items if i.get("status") == "doing")
    done = sum(1 for i in sprint_items if i.get("status") == "done")
    agent_items = [i for i in sprint_items if i.get("executor") == "agent"]
    unowned_agent = [i["id"] for i in agent_items if not str(i.get("assignee", "")).strip()]

    done_estimates = [i["estimate"] for i in sprint_items if i.get("status") == "done" and isinstance(i.get("estimate"), int)]
    total_estimates = [i["estimate"] for i in sprint_items if isinstance(i.get("estimate"), int)]
    velocity_line = (
        f"Сумма оценок Done: {sum(done_estimates)} из {sum(total_estimates)} (один спринт не задаёт тренд)"
        if total_estimates
        else "Оценки (estimate) не заданы — velocity по баллам не вычисляется"
    )

    member_lines = []
    for m in ctx.members:
        name = m["name"]
        owned = [i for i in sprint_items if i.get("assignee") == name]
        reviews = sum(1 for i in owned if i.get("executor") == "agent")
        member_lines.append(f"  - {name} ({m.get('role') or 'роль не указана'}): задач в спринте {len(owned)}, из них ревью ИИ-агента {reviews}")

    unassigned = [i["id"] for i in sprint_items if not str(i.get("assignee", "")).strip()]

    lines = [
        "## Фактические метрики спринта и команды (не используй для рейтинга людей)",
        f"- Цель спринта: {sprint_goal or 'не задана'}",
        f"- Статусы задач спринта ({len(sprint_items)} шт.): К выполнению={todo}, В работе={doing}, Готово={done}",
        f"- Исполнители: Человек={len(sprint_items) - len(agent_items)}, ИИ-агент={len(agent_items)}",
        f"- {velocity_line}",
    ]
    if unowned_agent:
        lines.append(f"- ВНИМАНИЕ: задачи ИИ-агента без владельца-ревьюера: {', '.join(unowned_agent)}")
    if unassigned:
        lines.append(f"- Задачи без назначенного ответственного: {', '.join(unassigned)}")
    if member_lines:
        lines.append("- Распределение по участникам:")
        lines.extend(member_lines)
    return "\n".join(lines)


class CeremonyAgent(BaseAgent):
    knowledge_files = ["10-rituals.md", "11-team-metrics.md"]
    use_gatekeeper = False

    def __init__(self, ceremony: str) -> None:
        self.stage = ceremony
        self.prompt_file = f"ceremony_{ceremony}.md"
        self.artifact_type = None
        super().__init__()
        # Церемонии не перезаписывают артефакты этапов напрямую
        self.artifact_type = None

    def context_block(self, ctx: ProjectContext) -> str:
        return super().context_block(ctx) + "\n\n" + format_team_metrics(ctx)

    def parse(self, data, ctx):
        result = super().parse(data, ctx)
        result.artifact = None
        result.ready_for_next = False
        return result
