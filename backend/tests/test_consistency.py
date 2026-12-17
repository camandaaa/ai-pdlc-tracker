import pytest

from app import llm
from app.agents.base import ProjectContext
from app.agents.usm import UsmAgent
from app.artifacts import ArtifactError, update


def sample_usm():
    return {
        "mvp_release": 1,
        "activities": [
            {
                "id": "a1",
                "title": "Бронирование оборудования",
                "steps": [
                    {
                        "id": "s1",
                        "title": "Выбирает комплект",
                        "stories": [
                            {"id": "st1", "title": "Видит свободные комплекты", "release": 1},
                            {"id": "st2", "title": "Фильтрует по датчикам", "release": 2},
                        ],
                    },
                    {
                        "id": "s2",
                        "title": "Отправляет заявку",
                        "stories": [
                            {"id": "st3", "title": "Оформляет индивидуальную заявку", "release": 1},
                        ],
                    },
                ],
            }
        ],
    }


def test_agent_cannot_silently_delete_usm_stories_but_manual_edit_can():
    current = sample_usm()
    dropped = sample_usm()
    dropped["activities"][0]["steps"][0]["stories"] = [dropped["activities"][0]["steps"][0]["stories"][0]]

    with pytest.raises(ArtifactError, match="истории USM"):
        update("usm", current, dropped, from_agent=True)

    with pytest.raises(llm.LLMError):
        UsmAgent().parse(
            {"reply": "Убрал лишнее", "artifact": dropped, "ready_for_next": False, "hint_level": 0},
            ProjectContext("Pilot", [], {"usm": current}, []),
        )

    # Moving a story to a later release preserves its ID and is allowed for agent
    deferred = sample_usm()
    deferred["activities"][0]["steps"][0]["stories"][1]["release"] = 3
    res = update("usm", current, deferred, from_agent=True)
    assert res["activities"][0]["steps"][0]["stories"][1]["release"] == 3

    # Manual edit (from_agent=False) can delete stories freely
    manual = update("usm", current, dropped, from_agent=False)
    assert [s["id"] for s in manual["activities"][0]["steps"][0]["stories"]] == ["st1"]


def test_change_set_supports_usm_with_apply_undo_and_blocks_story_deletion(client, project, monkeypatch):
    base = f"/projects/{project}"
    assert client.put(f"{base}/artifacts/usm", json=sample_usm()).status_code == 200
    assert client.put(f"{base}/artifacts/canvas", json={"audience": "Отдельные студенты"}).status_code == 200
    source = client.post(
        f"{base}/sources",
        json={"title": "P01", "text": "Я староста. Бронирую оборудование для всей группы.", "kind": "real"},
    ).json()
    citation = [{"source_id": source["id"], "quote": "Бронирую оборудование для всей группы."}]

    # Deleting st2 inside a ChangeSet must fail validation (503) without modifying artifacts
    bad_usm = sample_usm()
    bad_usm["activities"][0]["steps"][0]["stories"] = [bad_usm["activities"][0]["steps"][0]["stories"][0]]
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "summary": "Убрать фильтр",
            "changes": [{"artifact_type": "usm", "patch": bad_usm, "reason": "По интервью", "citations": citation}],
        },
    )
    assert client.post(f"{base}/changes", json={"message": "Обнови USM", "source_ids": [source["id"]]}).status_code == 503

    # Adding a new story st4 while preserving st1..st3 succeeds, applies, and undoes cleanly
    updated_usm = sample_usm()
    updated_usm["activities"][0]["steps"][1]["stories"].append(
        {"id": "st4", "title": "Оформляет групповую заявку", "release": 1}
    )
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "summary": "Добавить групповую историю",
            "changes": [
                {"artifact_type": "canvas", "patch": {"audience": "Старосты групп"}, "reason": "Роль из P01", "citations": citation},
                {"artifact_type": "usm", "patch": updated_usm, "reason": "Групповая заявка в MVP", "citations": citation},
            ],
        },
    )
    proposed = client.post(f"{base}/changes", json={"message": "Обнови Canvas и USM", "source_ids": [source["id"]]})
    assert proposed.status_code == 200, proposed.text
    change = proposed.json()
    assert [c["artifact_type"] for c in change["changes"]] == ["canvas", "usm"]

    assert client.post(f"{base}/changes/{change['id']}/apply").status_code == 200
    stories_after = [
        s["id"]
        for a in client.get(f"{base}/artifacts/usm").json()["activities"]
        for st in a["steps"]
        for s in st["stories"]
    ]
    assert stories_after == ["st1", "st2", "st3", "st4"]

    assert client.post(f"{base}/changes/{change['id']}/undo").status_code == 200
    assert client.get(f"{base}/artifacts/usm").json() == sample_usm()


def test_cross_artifact_link_cleanup_and_sprint_validation(client, project):
    base = f"/projects/{project}"
    assert client.put(f"{base}/artifacts/usm", json=sample_usm()).status_code == 200
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={
                "items": [
                    {"id": "b1", "title": "Список комплектов", "story_id": "st1", "priority": "must"},
                    {"id": "b2", "title": "Фильтр датчиков", "story_id": "st2", "priority": "should"},
                    {"id": "b3", "title": "Тёмная тема", "priority": "wont"},
                ]
            },
        ).status_code
        == 200
    )

    # Manual PUT /artifacts/sprint rejects unknown IDs and 'wont' IDs
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Цель", "item_ids": ["b999"]}).status_code == 422
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Цель", "item_ids": ["b1", "b3"]}).status_code == 422
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Цель", "item_ids": ["b1", "b2"]}).status_code == 200

    # Deleting st2 in USM clears dangling story_id on b2 while keeping b1 -> st1
    usm_without_st2 = sample_usm()
    usm_without_st2["activities"][0]["steps"][0]["stories"] = [
        usm_without_st2["activities"][0]["steps"][0]["stories"][0]
    ]
    assert client.put(f"{base}/artifacts/usm", json=usm_without_st2).status_code == 200
    items = {i["id"]: i for i in client.get(f"{base}/artifacts/backlog").json()["items"]}
    assert items["b1"]["story_id"] == "st1"
    assert items["b2"]["story_id"] is None

    # Moving b2 to 'wont' automatically removes it from active sprint.item_ids
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={"items": [{"id": "b1"}, {"id": "b2", "priority": "wont"}, {"id": "b3"}]},
        ).status_code
        == 200
    )
    assert client.get(f"{base}/artifacts/sprint").json()["item_ids"] == ["b1"]


def test_operational_updates_and_ceremonies_do_not_invalidate_unrelated_change_sets(client, project, monkeypatch):
    base = f"/projects/{project}"
    assert client.put(f"{base}/artifacts/canvas", json={"audience": "Отдельные студенты"}).status_code == 200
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
                        "assignee": "Никита",
                        "status": "todo",
                    }
                ]
            },
        ).status_code
        == 200
    )
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Спринт 1", "item_ids": ["b1"]}).status_code == 200
    source = client.post(
        f"{base}/sources",
        json={"title": "P01", "text": "Бронирую оборудование для всей группы.", "kind": "real"},
    ).json()
    citation = [{"source_id": source["id"], "quote": "Бронирую оборудование для всей группы."}]

    # Propose a ChangeSet that only touches canvas (not backlog)
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "summary": "Уточнить аудиторию",
            "changes": [
                {"artifact_type": "canvas", "patch": {"audience": "Старосты групп"}, "reason": "Из P01", "citations": citation}
            ],
        },
    )
    change = client.post(f"{base}/changes", json={"message": "Пересмотри Canvas", "source_ids": [source["id"]]}).json()

    # 1. Daily ceremony chat must NOT invalidate the pending ChangeSet
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {"reply": "Что блокирует b1?", "artifact": None, "ready_for_next": False, "hint_level": 0},
    )
    assert client.post(f"{base}/chat", json={"message": "Начинаем Daily", "ceremony": "daily"}).status_code == 200

    # 2. Operational status + DoD toggle on backlog must NOT invalidate the unrelated ChangeSet
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={
                "items": [
                    {
                        "id": "b1",
                        "status": "doing",
                        "dod_checks": {
                            "diff_reviewed": True,
                            "tests_run": False,
                            "manual_check": False,
                            "no_secrets": False,
                        },
                    }
                ]
            },
        ).status_code
        == 200
    )

    # 3. Sprint planning update / close must NOT invalidate the unrelated ChangeSet
    assert client.put(f"{base}/artifacts/sprint", json={"goal": "Спринт 1 (уточнён)", "item_ids": ["b1"]}).status_code == 200
    assert client.post(f"{base}/sprints/close", json={"carry_over_unfinished": True}).status_code == 200

    # Pending ChangeSet still applies cleanly!
    applied = client.post(f"{base}/changes/{change['id']}/apply")
    assert applied.status_code == 200, applied.text
    assert client.get(f"{base}/artifacts/canvas").json()["audience"] == "Старосты групп"


def test_backlog_operational_edit_still_protects_backlog_change_set_apply_and_undo(client, project, monkeypatch):
    base = f"/projects/{project}"
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={"items": [{"id": "b1", "title": "Форма", "priority": "must", "status": "todo"}]},
        ).status_code
        == 200
    )
    source = client.post(
        f"{base}/sources",
        json={"title": "P01", "text": "Нужна групповая заявка.", "kind": "real"},
    ).json()
    citation = [{"source_id": source["id"], "quote": "Нужна групповая заявка."}]

    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "summary": "Добавить групповую заявку",
            "changes": [
                {
                    "artifact_type": "backlog",
                    "patch": {"items": [{"id": "b1"}, {"id": "b2", "title": "Групповая заявка"}]},
                    "reason": "Из P01",
                    "citations": citation,
                }
            ],
        },
    )

    # Case A: Operational status change on backlog BEFORE apply() must still block apply() with 409
    c1 = client.post(f"{base}/changes", json={"message": "Обнови бэклог", "source_ids": [source["id"]]}).json()
    assert client.put(f"{base}/artifacts/backlog", json={"items": [{"id": "b1", "status": "doing"}]}).status_code == 200
    assert client.post(f"{base}/changes/{c1['id']}/apply").status_code == 409

    # Case B: Operational status change on backlog AFTER apply() must block undo() with 409 (no silent erase)
    c2 = client.post(f"{base}/changes", json={"message": "Обнови бэклог", "source_ids": [source["id"]]}).json()
    assert client.post(f"{base}/changes/{c2['id']}/apply").status_code == 200
    assert (
        client.put(
            f"{base}/artifacts/backlog",
            json={"items": [{"id": "b1", "status": "done"}, {"id": "b2", "status": "doing"}]},
        ).status_code
        == 200
    )
    assert client.post(f"{base}/changes/{c2['id']}/undo").status_code == 409
    assert client.get(f"{base}/artifacts/backlog").json()["items"][0]["status"] == "done"
