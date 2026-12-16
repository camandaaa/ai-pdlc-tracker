import pytest
from app import llm
from app.agents import get_agent
from app.agents.base import ProjectContext
from app.agents.ceremony import CeremonyAgent


@pytest.mark.parametrize("ceremony", ["daily", "demo", "retro"])
def test_ceremony_agents_registered_and_never_mutate_artifacts(client, project, monkeypatch, ceremony):
    agent = get_agent(ceremony, None)
    assert isinstance(agent, CeremonyAgent)

    base = f"/projects/{project}"
    assert client.put(f"{base}/artifacts/ikr", json={"problem": "Не трогать"}).status_code == 200

    # Even if LLM attempts to send an artifact and ready_for_next=True, ceremony must not mutate artifacts
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": f"Разбираем {ceremony}",
            "artifact": {"problem": "Перезаписано"},
            "ready_for_next": True,
            "hint_level": 0,
        },
    )

    res = client.post(f"{base}/chat", json={"message": "Начнём встречу", "ceremony": ceremony})
    assert res.status_code == 200
    body = res.json()
    assert body["stage"] == ceremony
    assert body["substep"] is None
    assert body["artifact"] is None
    assert body["ready_for_next"] is False

    # Separate message history stored under ceremony key, stage artifacts untouched
    msgs = client.get(f"{base}/messages?stage={ceremony}").json()
    assert len(msgs) == 2
    assert client.get(f"{base}/artifacts/ikr").json()["problem"] == "Не трогать"


def test_ceremony_context_includes_factual_team_metrics():
    ctx = ProjectContext(
        "Pilot",
        [{"name": "Никита", "role": "Dev"}, {"name": "Аня", "role": "PM"}],
        {
            "backlog": {
                "items": [
                    {
                        "id": "b1",
                        "title": "Форма",
                        "priority": "must",
                        "estimate": 5,
                        "executor": "agent",
                        "assignee": "",
                        "status": "doing",
                    },
                    {
                        "id": "b2",
                        "title": "Тест",
                        "priority": "must",
                        "estimate": 3,
                        "executor": "human",
                        "assignee": "Аня",
                        "status": "done",
                    },
                ]
            },
            "sprint": {"goal": "Показать бронирование к пятнице", "item_ids": ["b1", "b2"]},
        },
        [],
    )
    block = CeremonyAgent("retro").context_block(ctx)
    assert "В работе=1, Готово=1" in block
    assert "Человек=1, ИИ-агент=1" in block
    assert "Сумма оценок Done: 3 из 8" in block
    assert "задачи ИИ-агента без владельца-ревьюера: b1" in block


def test_update_members_replaces_team_and_validates_names(client, project):
    base = f"/projects/{project}"
    res = client.put(
        f"{base}/members",
        json=[
            {"name": "Аня", "role": "PM"},
            {"name": "Никита", "role": "Backend"},
            {"name": "Паша", "role": "Frontend"},
            {"name": "Матвей", "role": "QA"},
            {"name": "Даша", "role": "Design"},
        ],
    )
    assert res.status_code == 200
    members = res.json()["members"]
    assert len(members) == 5
    assert members[1]["name"] == "Никита"

    # Empty whitespace name must fail
    bad = client.put(f"{base}/members", json=[{"name": "   ", "role": "Dev"}])
    assert bad.status_code == 422
