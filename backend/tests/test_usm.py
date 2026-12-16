import pytest
from app import llm
from app.agents import get_agent
from app.agents.base import ProjectContext
from app.agents.usm import UsmAgent


def valid_usm():
    return {
        "mvp_release": 1,
        "activities": [
            {
                "id": "a1",
                "title": "Бронирование оборудования",
                "steps": [
                    {
                        "id": "s1",
                        "title": "Выбирает оборудование",
                        "stories": [
                            {"id": "st1", "title": "Видит свободные наборы", "release": 1},
                            {"id": "st2", "title": "Фильтрует по лаборатории", "release": 2},
                        ],
                    },
                    {
                        "id": "s2",
                        "title": "Отправляет заявку",
                        "stories": [
                            {"id": "st3", "title": "Отправляет групповую заявку", "release": 1},
                        ],
                    },
                ],
            }
        ],
    }


def test_usm_agent_is_registered_and_checks_end_to_end_mvp():
    agent = get_agent("usm", None)
    assert isinstance(agent, UsmAgent)

    complete = valid_usm()
    assert agent.meets_criteria(complete)

    # Gap in step s2: no release <= 1 story
    gapped = valid_usm()
    gapped["activities"][0]["steps"][1]["stories"][0]["release"] = 2
    assert not agent.meets_criteria(gapped)

    # Only one step is not an end-to-end journey
    single_step = valid_usm()
    single_step["activities"][0]["steps"] = single_step["activities"][0]["steps"][:1]
    assert not agent.meets_criteria(single_step)

    # Model claiming ready_for_next=True cannot bypass meets_criteria
    res = agent.parse(
        {"reply": "Готово", "artifact": gapped, "ready_for_next": True, "hint_level": 0},
        ProjectContext("Pilot", [], {}, []),
    )
    assert not res.ready_for_next


@pytest.mark.parametrize("mutator", ["dup_story", "dup_step", "bad_release", "bad_mvp"])
def test_usm_rejects_duplicate_ids_and_invalid_releases(client, project, mutator):
    data = valid_usm()
    if mutator == "dup_story":
        data["activities"][0]["steps"][1]["stories"][0]["id"] = "st1"
    elif mutator == "dup_step":
        data["activities"][0]["steps"][1]["id"] = "s1"
    elif mutator == "bad_release":
        data["activities"][0]["steps"][0]["stories"][0]["release"] = 0
    else:
        data["mvp_release"] = 0

    with pytest.raises(llm.LLMError):
        UsmAgent().parse(
            {"reply": "Карта", "artifact": data, "ready_for_next": True, "hint_level": 0},
            ProjectContext("Pilot", [], {}, []),
        )

    assert client.put(f"/projects/{project}/artifacts/usm", json=data).status_code == 422


def test_usm_chat_saves_artifact_and_marks_ready(client, project, monkeypatch):
    base = f"/projects/{project}"
    # Advance through ikr -> goals -> canvas -> research(4 substeps) -> usm (7 steps)
    for _ in range(7):
        res = client.post(f"{base}/stage/next")
        assert res.status_code == 200
    assert client.get(base).json()["stage"] == "usm"

    usm = valid_usm()
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {"reply": "Собрали карту", "artifact": usm, "ready_for_next": True, "hint_level": 0},
    )
    res = client.post(f"{base}/chat", json={"message": "Построй карту", "mode": "fast"})
    assert res.status_code == 200
    body = res.json()
    assert body["stage"] == "usm"
    assert body["ready_for_next"] is True
    assert body["artifact"] == usm
    assert client.get(f"{base}/artifacts/usm").json() == usm
