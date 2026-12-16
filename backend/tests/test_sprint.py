import pytest
from app import llm
from app.agents import get_agent
from app.agents.base import ProjectContext
from app.agents.sprint import SprintAgent


SPRINT_DEFAULTS = {"start_date": "", "end_date": "", "capacity_hours": None, "capacity_notes": ""}


def backlog_ctx():
    return ProjectContext(
        "Pilot",
        [{"name": "Никита", "role": "Dev"}, {"name": "Аня", "role": "PM"}],
        {
            "backlog": {
                "items": [
                    {
                        "id": "b1",
                        "title": "Подсказка этажа",
                        "priority": "must",
                        "executor": "agent",
                        "assignee": "Никита",
                        "status": "todo",
                    },
                    {
                        "id": "b2",
                        "title": "Тест с 3 студентами",
                        "priority": "should",
                        "executor": "human",
                        "assignee": "Аня",
                        "status": "todo",
                    },
                    {
                        "id": "b3",
                        "title": "Тёмная тема",
                        "priority": "wont",
                        "executor": "agent",
                        "assignee": "",
                        "status": "todo",
                    },
                ]
            }
        },
        [],
    )


def test_sprint_agent_registered_and_validates_backlog_ids():
    agent = get_agent("sprint", None)
    assert isinstance(agent, SprintAgent)

    res = agent.parse(
        {
            "reply": "План спринта готов",
            "artifact": {"goal": "К пятнице проверить поиск этажа на 3 студентах", "item_ids": ["b1", "b2"]},
            "ready_for_next": True,
            "hint_level": 0,
        },
        backlog_ctx(),
    )
    assert res.ready_for_next
    assert res.artifact == {
        **SPRINT_DEFAULTS,
        "goal": "К пятнице проверить поиск этажа на 3 студентах",
        "item_ids": ["b1", "b2"],
    }

    # Missing goal cannot be ready
    no_goal = agent.parse(
        {"reply": "Ок", "artifact": {"goal": "   ", "item_ids": ["b1"]}, "ready_for_next": True, "hint_level": 0},
        backlog_ctx(),
    )
    assert not no_goal.ready_for_next

    # Non-existent backlog ID must be rejected
    with pytest.raises(llm.LLMError, match="не найдена в бэклоге"):
        agent.parse(
            {"reply": "Ок", "artifact": {"goal": "Цель", "item_ids": ["b99"]}, "ready_for_next": True, "hint_level": 0},
            backlog_ctx(),
        )

    # 'wont' item must be rejected
    with pytest.raises(llm.LLMError, match="wont"):
        agent.parse(
            {"reply": "Ок", "artifact": {"goal": "Цель", "item_ids": ["b1", "b3"]}, "ready_for_next": True, "hint_level": 0},
            backlog_ctx(),
        )


def test_sprint_rejects_duplicate_or_empty_item_ids(client, project):
    for bad in [["b1", "b1"], [""]]:
        with pytest.raises(llm.LLMError):
            SprintAgent().parse(
                {"reply": "Ок", "artifact": {"goal": "Цель", "item_ids": bad}, "ready_for_next": True, "hint_level": 0},
                backlog_ctx(),
            )
        assert client.put(f"/projects/{project}/artifacts/sprint", json={"goal": "Цель", "item_ids": bad}).status_code == 422


def test_sprint_chat_saves_artifact_and_marks_ready(client, project, monkeypatch):
    base = f"/projects/{project}"
    assert client.put(
        f"{base}/artifacts/backlog",
        json={"items": [{"id": "b1", "title": "Форма заявки", "priority": "must", "executor": "agent"}]},
    ).status_code == 200

    # Advance through ikr -> goals -> canvas -> research(4 substeps) -> usm -> backlog -> sprint (9 steps)
    for _ in range(9):
        res = client.post(f"{base}/stage/next")
        assert res.status_code == 200
    assert client.get(base).json()["stage"] == "sprint"

    sprint = {"goal": "Показать сквозную групповую заявку к пятнице", "item_ids": ["b1"]}
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {"reply": "Спланировали спринт", "artifact": sprint, "ready_for_next": True, "hint_level": 0},
    )
    res = client.post(f"{base}/chat", json={"message": "Собери спринт", "mode": "fast"})
    assert res.status_code == 200
    body = res.json()
    assert body["stage"] == "sprint"
    assert body["ready_for_next"] is True
    assert body["artifact"] == {**SPRINT_DEFAULTS, **sprint}
    assert client.get(f"{base}/artifacts/sprint").json() == {**SPRINT_DEFAULTS, **sprint}
