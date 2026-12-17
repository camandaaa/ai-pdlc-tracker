from unittest.mock import Mock

from app import llm
from app.agents import CeremonyAgent, GoalsAgent, ResearchAgent
from app.agents.base import ProjectContext
from app.agents.goals import CRITERIA


def test_change_set_repairs_invalid_first_attempt_and_normalizes_quotes(client, project, monkeypatch):
    base = f"/projects/{project}"
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={
                "items": [
                    {
                        "id": "b1",
                        "title": "Форма заявки",
                        "priority": "must",
                        "executor": "agent",
                        "assignee": "Паша",
                        "status": "done",
                        "dod_checks": {
                            "diff_reviewed": True,
                            "tests_run": True,
                            "manual_check": True,
                            "no_secrets": True,
                        },
                    }
                ]
            },
        ).status_code
        == 200
    )
    source = client.post(
        f"{base}/sources",
        json={"title": "P01", "text": "Я староста. Отправил одну общую заявку для группы.", "kind": "real"},
    ).json()

    # 1st attempt illegally resets dod_checks on b1; 2nd attempt fixes patch and uses «...» quote with different case
    chat = Mock(
        side_effect=[
            {
                "summary": "Добавить групповую заявку",
                "changes": [
                    {
                        "artifact_type": "backlog",
                        "patch": {
                            "items": [
                                {"id": "b1", "dod_checks": {"diff_reviewed": False}},
                                {"id": "b2", "title": "Групповая заявка"},
                            ]
                        },
                        "reason": "Из P01",
                        "citations": [{"source_id": source["id"], "quote": "одну общую заявку"}],
                    }
                ],
            },
            {
                "summary": "Добавить групповую заявку",
                "changes": [
                    {
                        "artifact_type": "backlog",
                        "patch": {"items": [{"id": "b1"}, {"id": "b2", "title": "Групповая заявка"}]},
                        "reason": "Из P01",
                        "citations": [{"source_id": source["id"], "quote": "«Одну  общую заявку»"}],
                    }
                ],
            },
        ]
    )
    monkeypatch.setattr(llm, "chat_json", chat)
    res = client.post(f"{base}/changes", json={"message": "Обнови бэклог", "source_ids": [source["id"]]})
    assert res.status_code == 200, res.text
    assert chat.call_count == 2
    assert len(res.json()["changes"]) == 1
    assert [i["id"] for i in res.json()["changes"][0]["after"]["items"]] == ["b1", "b2"]


def test_goals_agent_assesses_existing_goals_even_when_generator_returns_null_artifact(monkeypatch):
    goal_text = "За 21 день снизить время заявки с 10 до 5 минут у 20 студентов; замерять по журналу и пересматривать по пятницам."
    existing = {
        "goals": [
            {"id": "g1", "text": goal_text, "criteria": {k: False for k in CRITERIA}, "comment": "", "assessment": {}},
            {"id": "g2", "text": goal_text, "criteria": {k: False for k in CRITERIA}, "comment": "", "assessment": {}},
        ]
    }
    calls = iter(
        [
            {"reply": "Запускаю независимую проверку целей.", "artifact": None, "ready_for_next": False, "hint_level": 0},
            {
                "goals": [
                    {
                        "id": gid,
                        "assessment": {
                            k: {"status": "pass", "evidence": "За 21 день", "reason": "Ок"} for k in CRITERIA
                        },
                    }
                    for gid in ("g1", "g2")
                ]
            },
        ]
    )
    monkeypatch.setattr(llm, "chat_json", lambda _: next(calls))
    res = GoalsAgent().run(
        ProjectContext("Pilot", [], {"goals": existing}, []),
        "Проверь текущие цели проекта по всем 7 критериям SMARTER с основаниями.",
        "teach",
    )
    assert res.artifact is not None
    assert res.ready_for_next is True
    assert "Итог независимой проверки SMARTER" in res.reply


def test_goals_agent_does_not_override_secret_leak_block(monkeypatch):
    goal_text = "За 21 день снизить время с 10 до 5 минут; ключ sk-1234567890abcdefghijklmnop; пересмотр по пятницам."
    existing = {
        "goals": [
            {"id": "g1", "text": goal_text, "criteria": {k: False for k in CRITERIA}, "comment": "", "assessment": {}},
            {"id": "g2", "text": goal_text, "criteria": {k: False for k in CRITERIA}, "comment": "", "assessment": {}},
        ]
    }
    calls = iter(
        [
            {"reply": "Ок", "artifact": None, "ready_for_next": True, "hint_level": 0},
            {
                "goals": [
                    {
                        "id": gid,
                        "assessment": {
                            k: {"status": "pass", "evidence": "За 21 день", "reason": "Ок"} for k in CRITERIA
                        },
                    }
                    for gid in ("g1", "g2")
                ]
            },
        ]
    )
    monkeypatch.setattr(llm, "chat_json", lambda _: next(calls))
    res = GoalsAgent().run(ProjectContext("Pilot", [], {"goals": existing}, []), "Проверь SMARTER", "teach")
    assert res.ready_for_next is False


def test_new_goals_have_empty_comment_while_edited_goals_flag_recheck(client, project):
    base = f"/projects/{project}"
    created = client.put(f"{base}/artifacts/goals", json={"goals": [{"id": "g1", "text": "Первая цель"}]}).json()
    assert created["goals"][0]["comment"] == ""

    edited = client.put(f"{base}/artifacts/goals", json={"goals": [{"id": "g1", "text": "Изменённая цель"}]}).json()
    assert "Цель изменена" in edited["goals"][0]["comment"]


def test_sprint_rejects_adding_already_done_task_but_keeps_existing_done_task(client, project):
    base = f"/projects/{project}"
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={
                "items": [
                    {"id": "b1", "title": "Уже сделана раньше", "priority": "must", "status": "done"},
                    {"id": "b2", "title": "В работе", "priority": "must", "status": "todo"},
                ]
            },
        ).status_code
        == 200
    )
    # Cannot add already-done b1 into a fresh sprint
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Спринт 1", "item_ids": ["b1"]}).status_code == 422
    # Adding todo b2 succeeds
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Спринт 1", "item_ids": ["b2"]}).status_code == 200
    # Marking b2 done while it is ALREADY in the sprint still allows editing sprint goal
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={"items": [{"id": "b1"}, {"id": "b2", "status": "done"}]},
        ).status_code
        == 200
    )
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Спринт 1 (обновлён)", "item_ids": ["b2"]}).status_code == 200


def test_non_saving_agents_do_not_inject_fast_draft_mode_prompt():
    ctx = ProjectContext("Pilot", [], {}, [])
    assert "Сразу предложи черновик артефакта" not in CeremonyAgent("daily").system_prompt(ctx, "fast")
    assert "Сразу предложи черновик артефакта" not in ResearchAgent("respondent").system_prompt(ctx, "fast")


def test_usm_update_fills_omitted_titles_for_existing_ids_while_still_blocking_story_deletion():
    from app.artifacts import ArtifactError, update

    current = {
        "mvp_release": 1,
        "activities": [
            {
                "id": "a1",
                "title": "Выбор комплекта",
                "steps": [
                    {
                        "id": "s1",
                        "title": "Оформляет заявку",
                        "stories": [
                            {"id": "st1", "title": "Индивидуальная заявка", "release": 1},
                        ],
                    }
                ],
            }
        ],
    }
    # Omitting title on existing a1/s1/st1 while adding st2 succeeds cleanly
    patch = {
        "activities": [
            {
                "id": "a1",
                "steps": [
                    {
                        "id": "s1",
                        "stories": [
                            {"id": "st1"},
                            {"id": "st2", "title": "Групповая заявка", "release": 1},
                        ],
                    }
                ],
            }
        ]
    }
    updated = update("usm", current, patch, from_agent=True)
    assert updated["activities"][0]["title"] == "Выбор комплекта"
    assert updated["activities"][0]["steps"][0]["title"] == "Оформляет заявку"
    assert [s["id"] for s in updated["activities"][0]["steps"][0]["stories"]] == ["st1", "st2"]
    assert updated["activities"][0]["steps"][0]["stories"][0]["title"] == "Индивидуальная заявка"

    # Dropping st1 still fails under from_agent=True
    dropped = {"activities": [{"id": "a1", "steps": [{"id": "s1", "stories": [{"id": "st2", "title": "Новая", "release": 1}]}]}]}
    import pytest

    with pytest.raises(ArtifactError, match="истории USM"):
        update("usm", current, dropped, from_agent=True)
