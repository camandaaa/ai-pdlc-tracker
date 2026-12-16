from datetime import timedelta

from sqlmodel import select

from app import llm
from app.main import app, get_session
from app.models import TaskStatusEvent, now


SPRINT_DEFAULTS = {"start_date": "", "end_date": "", "capacity_hours": None, "capacity_notes": ""}


def _seed_sprint(client, project):
    base = f"/projects/{project}"
    assert client.put(
        f"{base}/artifacts/backlog",
        json={
            "items": [
                {
                    "id": "b1",
                    "title": "Форма заявки",
                    "priority": "must",
                    "estimate": 5,
                    "executor": "agent",
                    "dod_checks": {"diff_reviewed": True, "tests_run": True,
                                   "manual_check": True, "no_secrets": True},
                    "assignee": "Никита",
                    "status": "todo",
                },
                {
                    "id": "b2",
                    "title": "Тест с 3 студентами",
                    "priority": "must",
                    "estimate": 3,
                    "executor": "human",
                    "assignee": "Аня",
                    "status": "todo",
                },
            ]
        },
    ).status_code == 200
    assert client.put(
        f"{base}/artifacts/sprint",
        json={"goal": "Показать сквозное бронирование", "item_ids": ["b1", "b2"]},
    ).status_code == 200
    return base


def test_status_transitions_compute_real_cycle_time_and_burndown(client, project):
    base = _seed_sprint(client, project)

    # Move b1: todo -> doing -> done, b2: todo -> doing
    assert client.put(
        f"{base}/artifacts/backlog",
        json={"items": [{"id": "b1", "status": "doing"}, {"id": "b2", "status": "doing"}]},
    ).status_code == 200
    assert client.put(
        f"{base}/artifacts/backlog",
        json={"items": [{"id": "b1", "status": "done"}, {"id": "b2", "status": "doing"}]},
    ).status_code == 200

    # Backdate events to simulate a realistic multi-day sprint
    t_now = now()
    gen = app.dependency_overrides[get_session]()
    session = next(gen)
    try:
        events = list(
            session.exec(
                select(TaskStatusEvent)
                .where(TaskStatusEvent.project_id == project)
                .order_by(TaskStatusEvent.id)
            ).all()
        )
        assert len(events) == 5  # b1:todo, b2:todo, b1:doing, b2:doing, b1:done
        events[0].created_at = t_now - timedelta(days=2, hours=6)
        events[1].created_at = t_now - timedelta(days=2, hours=6)
        events[2].created_at = t_now - timedelta(days=1, hours=4)  # b1 doing
        events[3].created_at = t_now - timedelta(hours=3)  # b2 doing (3h ago)
        events[4].created_at = t_now - timedelta(days=1)  # b1 done (exact 4.0h cycle time)
        for ev in events:
            session.add(ev)
        session.commit()
    finally:
        gen.close()

    m = client.get(f"{base}/metrics").json()
    assert m["status_events_count"] == 5
    assert m["cycle_time"]["median_hours"] == 4.0
    assert len(m["cycle_time"]["completed_samples"]) == 1
    assert m["cycle_time"]["completed_samples"][0]["item_id"] == "b1"
    assert m["cycle_time"]["completed_samples"][0]["from_doing"] is True

    # Open WIP age kept strictly separate from completed cycle time
    assert len(m["cycle_time"]["in_progress_ages"]) == 1
    assert m["cycle_time"]["in_progress_ages"][0]["item_id"] == "b2"
    assert m["cycle_time"]["in_progress_ages"][0]["hours"] >= 2.9

    assert m["burndown"]["has_enough_days"] is True
    points = m["burndown"]["points"]
    assert points[0]["remaining_tasks"] == 2
    assert points[-1]["remaining_tasks"] == 1


def test_close_sprint_archives_velocity_and_carries_over_unfinished(client, project):
    base = _seed_sprint(client, project)
    assert client.put(
        f"{base}/artifacts/backlog",
        json={"items": [{"id": "b1", "status": "done"}, {"id": "b2", "status": "doing"}]},
    ).status_code == 200

    res1 = client.post(
        f"{base}/sprints/close",
        json={"estimate_unit": "SP", "carry_over_unfinished": True},
    )
    assert res1.status_code == 200
    body1 = res1.json()
    assert body1["closed"]["number"] == 1
    assert body1["closed"]["completed_count"] == 1
    assert body1["closed"]["planned_count"] == 2
    assert body1["closed"]["completed_estimate"] == 5
    assert body1["closed"]["planned_estimate"] == 8
    assert body1["closed"]["agent_completed"] == 1
    assert body1["project"]["artifacts"]["sprint"] == {**SPRINT_DEFAULTS, "goal": "", "item_ids": ["b2"]}
    assert body1["metrics"]["current_sprint_number"] == 2
    assert body1["metrics"]["velocity"]["trend_ready"] is False

    # Complete Sprint 2
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Завершить пилот", "item_ids": ["b2"]}).status_code == 200
    assert client.put(
        f"{base}/artifacts/backlog",
        json={"items": [{"id": "b1", "status": "done"}, {"id": "b2", "status": "done"}]},
    ).status_code == 200
    res2 = client.post(f"{base}/sprints/close", json={"estimate_unit": "SP", "carry_over_unfinished": False})
    assert res2.status_code == 200
    assert res2.json()["metrics"]["velocity"]["trend_ready"] is True
    assert len(res2.json()["metrics"]["velocity"]["sprints"]) == 2
    assert res2.json()["project"]["artifacts"]["sprint"] == {**SPRINT_DEFAULTS, "goal": "", "item_ids": []}

    # Closing an empty sprint must return 400
    assert client.post(f"{base}/sprints/close", json={}).status_code == 400


def test_retro_actions_crud_and_injection_into_retro_prompt(client, project, monkeypatch):
    base = _seed_sprint(client, project)

    created = client.post(
        f"{base}/retro-actions",
        json={
            "action": "Проверять открытые PR от ИИ-агентов в окно 18:00–19:00",
            "owner": "Никита",
            "due_date": "Спринт 2",
            "effect_signal": "Все PR получают отзыв за <= 1 рабочий день",
        },
    )
    assert created.status_code == 200
    action = created.json()
    assert action["status"] == "open"
    assert action["sprint_number"] == 1

    # Retro ceremony prompt must receive the open action item to check it
    seen_prompts = []

    def fake_llm(messages):
        seen_prompts.append(messages[0]["content"])
        return {"reply": "Проверим прошлое улучшение по окну ревью.", "artifact": None, "ready_for_next": False, "hint_level": 0}

    monkeypatch.setattr(llm, "chat_json", fake_llm)
    assert client.post(f"{base}/chat", json={"message": "Начнём Retro", "ceremony": "retro"}).status_code == 200
    assert "Проверять открытые PR от ИИ-агентов" in seen_prompts[0]

    # Mark action item verified
    patched = client.patch(
        f"{base}/retro-actions/{action['id']}",
        json={"status": "done", "outcome_note": "Медианное ожидание ревью снизилось до 2 часов"},
    )
    assert patched.status_code == 200
    assert patched.json()["status"] == "done"
    assert "2 часов" in patched.json()["outcome_note"]
    assert client.get(f"{base}/metrics").json()["retro_actions"]["done_count"] == 1


def test_ceremony_sessions_isolate_chat_histories(client, project, monkeypatch):
    base = f"/projects/{project}"
    s1 = client.post(f"{base}/ceremonies/daily/sessions", json={"title": "Daily #1"}).json()
    s2 = client.post(f"{base}/ceremonies/daily/sessions", json={"title": "Daily #2"}).json()
    assert [s["id"] for s in client.get(f"{base}/ceremonies/daily/sessions").json()] == [s2["id"], s1["id"]]

    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda msgs: {"reply": f"Ответ на: {msgs[-1]['content']}", "artifact": None, "ready_for_next": False, "hint_level": 0},
    )

    r1 = client.post(f"{base}/chat", json={"message": "Встреча 1", "ceremony": "daily", "session_id": s1["id"]})
    r2 = client.post(f"{base}/chat", json={"message": "Встреча 2", "ceremony": "daily", "session_id": s2["id"]})
    assert r1.status_code == 200 and r1.json()["substep"] == f"s{s1['id']}"
    assert r2.status_code == 200 and r2.json()["substep"] == f"s{s2['id']}"

    m1 = client.get(f"{base}/messages?stage=daily&substep=s{s1['id']}").json()
    m2 = client.get(f"{base}/messages?stage=daily&substep=s{s2['id']}").json()
    m_root = client.get(f"{base}/messages?stage=daily").json()
    assert len(m1) == 2 and m1[0]["content"] == "Встреча 1"
    assert len(m2) == 2 and m2[0]["content"] == "Встреча 2"
    assert m_root == []

    # Invalid/mismatched session rejected
    assert client.post(f"{base}/chat", json={"message": "x", "ceremony": "retro", "session_id": s1["id"]}).status_code == 404
    assert client.post(f"{base}/chat", json={"message": "x", "session_id": s1["id"]}).status_code == 422
