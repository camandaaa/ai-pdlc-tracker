from app import llm
from app.agents.base import ProjectContext
from app.agents.goals import CRITERIA, GoalsAgent


def test_substep_navigation_within_unlocked_stage(client, project):
    base = f"/projects/{project}"
    # Locked stage substep must be rejected
    assert client.post(f"{base}/stage/goto", json={"stage": "research", "substep": "synthesis"}).status_code == 400

    # Advance ikr -> goals -> canvas -> research (plan)
    for _ in range(3):
        res = client.post(f"{base}/stage/next")
        assert res.status_code == 200
    assert res.json()["stage"] == "research"
    assert res.json()["substep"] == "plan"

    # Switch directly to synthesis and back to questions
    res = client.post(f"{base}/stage/goto", json={"stage": "research", "substep": "synthesis"})
    assert res.status_code == 200
    assert res.json()["substep"] == "synthesis"

    res = client.post(f"{base}/stage/goto", json={"stage": "research", "substep": "questions"})
    assert res.status_code == 200
    assert res.json()["substep"] == "questions"

    # Unknown substep must fail without corrupting state
    assert client.post(f"{base}/stage/goto", json={"stage": "research", "substep": "unknown"}).status_code == 400
    assert client.get(base).json()["substep"] == "questions"


def test_list_projects_returns_summaries_with_member_counts(client):
    p1 = client.post("/projects", json={"name": "Первый", "members": [{"name": "Аня", "role": "PM"}]}).json()
    p2 = client.post(
        "/projects",
        json={
            "name": "Второй",
            "members": [
                {"name": "Иван", "role": "Dev"},
                {"name": "Оля", "role": "Design"},
            ],
        },
    ).json()

    items = client.get("/projects").json()
    assert [p["id"] for p in items[:2]] == [p2["id"], p1["id"]]
    assert items[0]["members_count"] == 2
    assert items[1]["members_count"] == 1


def test_goals_run_appends_grounded_smarter_summary(monkeypatch):
    calls = iter([
        {
            "reply": "Хорошая попытка, цель выглядит сильной!",
            "artifact": {
                "goals": [
                    {
                        "id": "g1",
                        "text": "Снизить время поиска аудитории с 10 до 2 минут",
                        "criteria": {k: True for k in CRITERIA},
                        "comment": "",
                    }
                ]
            },
            "ready_for_next": True,
            "hint_level": 0,
        },
        {
            "goals": [
                {
                    "id": "g1",
                    "assessment": {
                        k: (
                            {"status": "pass", "evidence": "с 10 до 2 минут", "reason": "Есть порог"}
                            if k == "measurable"
                            else {"status": "missing", "evidence": "", "reason": "Не указано"}
                        )
                        for k in CRITERIA
                    },
                }
            ]
        },
    ])
    monkeypatch.setattr(llm, "chat_json", lambda _: next(calls))

    result = GoalsAgent().run(ProjectContext("Pilot", [], {}, []), "Проверь цель", "teach")
    assert not result.ready_for_next
    assert "Итог независимой проверки SMARTER" in result.reply
    assert "S (Specific)" in result.reply
    assert "минимум 2" in result.reply


def test_manual_hypothesis_verdict_and_persona_preserve_insights(client, project):
    base = f"/projects/{project}"
    initial = {
        "hypotheses": [{"text": "Первокурсники теряются в корпусе А", "status": "open"}],
        "respondents": "6 первокурсников корпуса А",
        "insights": [
            {
                "source_id": 1,
                "quote": "Искал кабинет 10 минут",
                "text": "Теряют время на поиске этажа",
                "source": "P01",
                "canvas_change": "Уточнить подсказку этажа",
            }
        ],
    }
    assert client.put(f"{base}/artifacts/research", json=initial).status_code == 200

    res = client.put(
        f"{base}/artifacts/research",
        json={
            "hypotheses": [{"text": "Первокурсники теряются в корпусе А", "status": "confirmed"}],
            "persona": {"name": "Алексей, 1 курс", "description": "Впервые в корпусе А"},
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["hypotheses"][0]["status"] == "confirmed"
    assert data["persona"]["name"] == "Алексей, 1 курс"
    assert len(data["insights"]) == 1
    assert data["insights"][0]["quote"] == "Искал кабинет 10 минут"


def test_manual_backlog_update_keeps_items_and_updates_status(client, project):
    base = f"/projects/{project}"
    assert client.put(
        f"{base}/artifacts/backlog",
        json={"items": [{"id": "b1", "title": "Сделать форму", "priority": "must", "executor": "agent"}]},
    ).status_code == 200

    res = client.put(
        f"{base}/artifacts/backlog",
        json={
            "items": [
                {
                    "id": "b1",
                    "title": "Сделать форму",
                    "priority": "must",
                    "executor": "agent",
                    "status": "doing",
                    "assignee": "Никита",
                }
            ]
        },
    )
    assert res.status_code == 200
    item = res.json()["items"][0]
    assert item["status"] == "doing"
    assert item["assignee"] == "Никита"
    assert item["executor"] == "agent"


def test_extract_json_dict_handles_markdown_fences_and_noise():
    assert llm._extract_json_dict('{"reply": "ok"}') == {"reply": "ok"}
    assert llm._extract_json_dict('```json\n{"reply": "ok"}\n```') == {"reply": "ok"}
    assert llm._extract_json_dict('Вот ответ:\n{"reply": "ok", "hint_level": 0}\nУдачи!') == {
        "reply": "ok",
        "hint_level": 0,
    }
    assert llm._extract_json_dict("не json вообще") is None


def test_smarter_evidence_matcher_normalizes_case_and_quotes_but_rejects_hallucinations():
    from app.agents.goals import _evidence_in_text

    text = "За 21 день снизить время бронирования с 10 до 5 минут у 20 студентов."
    assert _evidence_in_text("За 21 день", text)
    assert _evidence_in_text("«за 21 день»", text)
    assert _evidence_in_text("с 10  до 5 минут", text)
    assert not _evidence_in_text("выдуманная цитата", text)
    assert not _evidence_in_text("   ", text)
