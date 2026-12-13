"""Честный расчёт командных метрик из истории статусов, архива спринтов и итогов Retro."""

from datetime import datetime, timedelta, timezone
from statistics import median
from typing import Any

from sqlmodel import Session, select

from app.models import (
    Artifact,
    RetroActionItem,
    SprintRecord,
    TaskStatusEvent,
    now,
)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def record_backlog_status_events(
    session: Session,
    project_id: int,
    old_data: dict[str, Any] | None,
    new_data: dict[str, Any],
) -> None:
    """Фиксировать каждый переход статуса задач бэклога с UTC-меткой времени."""
    old_items = {
        item["id"]: item.get("status", "todo")
        for item in (old_data or {}).get("items", [])
        if isinstance(item, dict) and item.get("id")
    }
    for item in new_data.get("items", []):
        if not isinstance(item, dict) or not item.get("id"):
            continue
        item_id = str(item["id"])
        new_status = str(item.get("status", "todo"))
        prev_status = old_items.get(item_id)
        if prev_status != new_status:
            session.add(
                TaskStatusEvent(
                    project_id=project_id,
                    item_id=item_id,
                    from_status=prev_status,
                    to_status=new_status,
                )
            )


def _compute_cycle_time(
    events: list[TaskStatusEvent],
    sprint_items: list[dict[str, Any]],
    current_time: datetime,
) -> dict[str, Any]:
    by_item: dict[str, list[TaskStatusEvent]] = {}
    for ev in events:
        by_item.setdefault(ev.item_id, []).append(ev)

    completed_samples: list[dict[str, Any]] = []
    in_progress_ages: list[dict[str, Any]] = []

    for item in sprint_items:
        item_id = item["id"]
        title = item.get("title", item_id)
        status = item.get("status", "todo")
        ev_list = by_item.get(item_id, [])

        if status == "done" and ev_list:
            # Найти последнее завершение (done) и ближайший предшествующий старт (doing)
            done_ev = next((e for e in reversed(ev_list) if e.to_status == "done"), None)
            if done_ev is not None:
                doing_ev = next(
                    (e for e in reversed(ev_list) if e.id <= done_ev.id and e.to_status == "doing"),
                    None,
                )
                start_ev = doing_ev or ev_list[0]
                if start_ev.id != done_ev.id:
                    hours = max(
                        0.0,
                        round((_as_utc(done_ev.created_at) - _as_utc(start_ev.created_at)).total_seconds() / 3600, 2),
                    )
                    completed_samples.append(
                        {
                            "item_id": item_id,
                            "title": title,
                            "hours": hours,
                            "from_doing": doing_ev is not None,
                        }
                    )
        elif status == "doing" and ev_list:
            doing_ev = next((e for e in reversed(ev_list) if e.to_status == "doing"), None)
            if doing_ev is not None:
                age_hours = max(
                    0.0,
                    round((_as_utc(current_time) - _as_utc(doing_ev.created_at)).total_seconds() / 3600, 2),
                )
                in_progress_ages.append(
                    {
                        "item_id": item_id,
                        "title": title,
                        "hours": age_hours,
                    }
                )

    median_hours = round(float(median([s["hours"] for s in completed_samples])), 2) if completed_samples else None

    if completed_samples:
        note = (
            f"Медианный cycle time по {len(completed_samples)} завершённым задачам: {median_hours} ч. "
            "Незавершённые задачи в работе показаны отдельно и не смешиваются с завершённым cycle time."
        )
    elif in_progress_ages:
        note = (
            "Завершённых переходов doing → done пока нет. "
            "Показан возраст незавершённых задач в работе; cycle time появится после закрытия первых карточек."
        )
    else:
        note = "История переходов статусов ещё не накопилась — меняйте статусы задач (todo → doing → done) для расчёта cycle time."

    return {
        "completed_samples": completed_samples,
        "median_hours": median_hours,
        "in_progress_ages": in_progress_ages,
        "note": note,
    }


def _compute_burndown(
    events: list[TaskStatusEvent],
    sprint_items: list[dict[str, Any]],
    sprint_start: datetime | None,
    current_time: datetime,
) -> dict[str, Any]:
    if not sprint_items:
        return {
            "points": [],
            "has_enough_days": False,
            "note": "Добавьте задачи в спринт, чтобы отслеживать burndown по дням.",
        }

    sprint_id_set = {item["id"] for item in sprint_items}
    relevant_events = [e for e in events if e.item_id in sprint_id_set]

    if relevant_events:
        first_dt = min(_as_utc(e.created_at) for e in relevant_events)
        if sprint_start is not None:
            first_dt = min(first_dt, _as_utc(sprint_start))
    elif sprint_start is not None:
        first_dt = _as_utc(sprint_start)
    else:
        first_dt = _as_utc(current_time)

    start_day = first_dt.date()
    end_day = max(start_day, _as_utc(current_time).date())
    # Ограничим горизонт последними 30 днями на случай очень старых тестовых проектов
    if (end_day - start_day).days > 30:
        start_day = end_day - timedelta(days=30)

    current_statuses = {item["id"]: item.get("status", "todo") for item in sprint_items}
    events_by_item: dict[str, list[TaskStatusEvent]] = {}
    for ev in relevant_events:
        events_by_item.setdefault(ev.item_id, []).append(ev)

    points: list[dict[str, Any]] = []
    day = start_day
    while day <= end_day:
        day_end = datetime(day.year, day.month, day.day, 23, 59, 59, tzinfo=timezone.utc)
        done_count = 0
        for item_id in sprint_id_set:
            ev_list = events_by_item.get(item_id, [])
            status_on_day = None
            for ev in ev_list:
                if _as_utc(ev.created_at) <= day_end:
                    status_on_day = ev.to_status
                else:
                    break
            if status_on_day is None:
                # Если событий до этого дня нет, используем текущий статус только на последний день
                status_on_day = current_statuses[item_id] if day == end_day else "todo"
            if status_on_day == "done":
                done_count += 1
        points.append(
            {
                "date": day.isoformat(),
                "remaining_tasks": len(sprint_id_set) - done_count,
                "done_tasks": done_count,
                "total_tasks": len(sprint_id_set),
            }
        )
        day += timedelta(days=1)

    has_enough_days = len(points) >= 2
    note = (
        f"Динамика оставшихся задач за {len(points)} дн. (резкие спады означают групповое закрытие, плато — возможное ожидание ревью)."
        if has_enough_days
        else "Собран срез только за 1 день — график burndown станет показательным со второго дня спринта."
    )
    return {
        "points": points,
        "has_enough_days": has_enough_days,
        "note": note,
    }


def compute_project_metrics(
    session: Session,
    project_id: int,
    artifacts: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Полный фактический срез метрик проекта для UI и CeremonyAgent."""
    current_time = now()
    backlog_items = artifacts.get("backlog", {}).get("items", [])
    by_id = {item["id"]: item for item in backlog_items if item.get("id")}
    sprint = artifacts.get("sprint", {})
    sprint_ids = sprint.get("item_ids", [])
    sprint_items = [by_id[i] for i in sprint_ids if i in by_id]

    closed_sprints = list(
        session.exec(
            select(SprintRecord)
            .where(SprintRecord.project_id == project_id)
            .order_by(SprintRecord.number)
        ).all()
    )
    current_sprint_number = (closed_sprints[-1].number + 1) if closed_sprints else 1

    events = list(
        session.exec(
            select(TaskStatusEvent)
            .where(TaskStatusEvent.project_id == project_id)
            .order_by(TaskStatusEvent.created_at, TaskStatusEvent.id)
        ).all()
    )

    retro_actions = list(
        session.exec(
            select(RetroActionItem)
            .where(RetroActionItem.project_id == project_id)
            .order_by(RetroActionItem.id.desc())
        ).all()
    )

    sprint_artifact_row = session.exec(
        select(Artifact).where(Artifact.project_id == project_id, Artifact.type == "sprint")
    ).first()
    sprint_start = (
        closed_sprints[-1].closed_at
        if closed_sprints
        else (sprint_artifact_row.updated_at if sprint_artifact_row else None)
    )

    todo = sum(1 for i in sprint_items if i.get("status") == "todo")
    doing = sum(1 for i in sprint_items if i.get("status") == "doing")
    done = sum(1 for i in sprint_items if i.get("status") == "done")
    agent_items = [i for i in sprint_items if i.get("executor") == "agent"]
    unowned_agent_ids = [i["id"] for i in agent_items if not str(i.get("assignee", "")).strip()]

    est_items = [i for i in sprint_items if isinstance(i.get("estimate"), int)]
    done_est = sum(i["estimate"] for i in est_items if i.get("status") == "done")
    total_est = sum(i["estimate"] for i in est_items)

    cycle_time = _compute_cycle_time(events, sprint_items, current_time)
    burndown = _compute_burndown(events, sprint_items, sprint_start, current_time)

    velocity_sprints = [
        {
            "id": s.id,
            "number": s.number,
            "goal": s.goal,
            "estimate_unit": s.estimate_unit,
            "planned_count": s.planned_count,
            "completed_count": s.completed_count,
            "planned_estimate": s.planned_estimate,
            "completed_estimate": s.completed_estimate,
            "human_completed": s.human_completed,
            "agent_completed": s.agent_completed,
            "closed_at": _as_utc(s.closed_at).isoformat(),
        }
        for s in closed_sprints
    ]
    trend_ready = len(closed_sprints) >= 2
    if trend_ready:
        counts = [s.completed_count for s in closed_sprints]
        velocity_note = (
            f"Завершено спринтов: {len(closed_sprints)}. Диапазон выполнения: {min(counts)}–{max(counts)} задач за спринт "
            "(ориентир для планирования, не KPI и не сравнение участников)."
        )
    elif len(closed_sprints) == 1:
        velocity_note = "Завершён 1 спринт — на одном спринте тренда velocity нет; сравнение появится после 2-го спринта."
    else:
        velocity_note = "Завершённых спринтов пока нет — закройте первый спринт, чтобы начать историю velocity."

    return {
        "current_sprint_number": current_sprint_number,
        "current_sprint": {
            "goal": str(sprint.get("goal", "")).strip(),
            "total": len(sprint_items),
            "todo": todo,
            "doing": doing,
            "done": done,
            "human_count": len(sprint_items) - len(agent_items),
            "agent_count": len(agent_items),
            "unowned_agent_ids": unowned_agent_ids,
            "has_estimates": bool(est_items),
            "done_estimate": done_est,
            "total_estimate": total_est,
        },
        "cycle_time": cycle_time,
        "burndown": burndown,
        "velocity": {
            "sprints": velocity_sprints,
            "trend_ready": trend_ready,
            "note": velocity_note,
        },
        "retro_actions": {
            "open_count": sum(1 for a in retro_actions if a.status == "open"),
            "done_count": sum(1 for a in retro_actions if a.status == "done"),
            "items": [
                {
                    "id": a.id,
                    "sprint_number": a.sprint_number,
                    "action": a.action,
                    "owner": a.owner,
                    "due_date": a.due_date,
                    "effect_signal": a.effect_signal,
                    "status": a.status,
                    "outcome_note": a.outcome_note,
                    "created_at": _as_utc(a.created_at).isoformat(),
                }
                for a in retro_actions
            ],
        },
        "status_events_count": len(events),
    }


def close_current_sprint(
    session: Session,
    project_id: int,
    artifacts: dict[str, dict[str, Any]],
    estimate_unit: str = "",
    carry_over_unfinished: bool = False,
) -> tuple[SprintRecord, dict[str, Any]]:
    """Заархивировать текущий спринт в SprintRecord и подготовить пустой/перенесённый следующий."""
    backlog_items = artifacts.get("backlog", {}).get("items", [])
    by_id = {item["id"]: item for item in backlog_items if item.get("id")}
    sprint = artifacts.get("sprint", {})
    sprint_ids = [i for i in sprint.get("item_ids", []) if i in by_id]
    sprint_items = [by_id[i] for i in sprint_ids]

    last = session.exec(
        select(SprintRecord)
        .where(SprintRecord.project_id == project_id)
        .order_by(SprintRecord.number.desc())
    ).first()
    number = (last.number + 1) if last else 1

    completed = [i for i in sprint_items if i.get("status") == "done"]
    unfinished_ids = [i["id"] for i in sprint_items if i.get("status") != "done"]

    est_items = [i for i in sprint_items if isinstance(i.get("estimate"), int)]
    planned_est = sum(i["estimate"] for i in est_items) if est_items else None
    completed_est = (
        sum(i["estimate"] for i in completed if isinstance(i.get("estimate"), int))
        if est_items
        else None
    )

    sprint_row = session.exec(
        select(Artifact).where(Artifact.project_id == project_id, Artifact.type == "sprint")
    ).first()
    started_at = last.closed_at if last else (sprint_row.updated_at if sprint_row else now())

    record = SprintRecord(
        project_id=project_id,
        number=number,
        goal=str(sprint.get("goal", "")).strip(),
        estimate_unit=estimate_unit.strip(),
        planned_count=len(sprint_items),
        completed_count=len(completed),
        planned_estimate=planned_est,
        completed_estimate=completed_est,
        human_completed=sum(1 for i in completed if i.get("executor") != "agent"),
        agent_completed=sum(1 for i in completed if i.get("executor") == "agent"),
        item_ids=sprint_ids,
        completed_item_ids=[i["id"] for i in completed],
        started_at=started_at,
        closed_at=now(),
    )
    session.add(record)
    next_sprint = {
        "goal": "",
        "item_ids": unfinished_ids if carry_over_unfinished else [],
    }
    return record, next_sprint
