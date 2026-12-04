from copy import deepcopy
import pytest
from app import llm

@pytest.fixture
def seeded(client, project):
    base = f"/projects/{project}"
    for type_, data in {
        "canvas": {"audience": "Отдельные студенты", "problem": "Очереди"},
        "goals": {"goals": [{"id": "g1", "text": "Пилот индивидуальных заявок"}, {"id": "g2", "text": "Снизить время"}]},
        "backlog": {"items": [{"id": "b1", "title": "Индивидуальные уведомления"}]},
    }.items():
        assert client.put(f"{base}/artifacts/{type_}", json=data).status_code == 200
    source = client.post(f"{base}/sources", json={"title": "P01", "text": "Я староста. Бронирую оборудование для всей группы.", "kind": "real"}).json()
    return base, source

def proposal(source):
    citation = [{"source_id": source["id"], "quote": "Бронирую оборудование для всей группы."}]
    return {"summary": "Проверить групповой сценарий", "changes": [
        {"artifact_type": "canvas", "patch": {"audience": "Старосты групп"}, "reason": "В интервью описана групповая заявка", "citations": citation},
        {"artifact_type": "goals", "patch": {"goals": [{"id": "g1", "text": "Пилот групповых заявок"}, {"id": "g2"}]}, "reason": "Пересмотреть состав пилота", "citations": citation},
        {"artifact_type": "backlog", "patch": {"items": [{"id": "b1", "priority": "wont"}, {"id": "b2", "title": "Групповая заявка"}]}, "reason": "Проверить новый сценарий", "citations": citation},
    ]}

def propose(client, monkeypatch, base, source, data=None):
    monkeypatch.setattr(llm, "chat_json", lambda _: proposal(source) if data is None else data)
    return client.post(f"{base}/changes", json={"message": "Что пересмотреть?", "source_ids": [source["id"]]})

def artifacts(client, base):
    return client.get(base).json()["artifacts"]

def test_preview_apply_and_undo_entire_package(client, seeded, monkeypatch):
    base, source = seeded
    before = artifacts(client, base)
    response = propose(client, monkeypatch, base, source)
    assert response.status_code == 200, response.text
    change = response.json()
    assert len(change["changes"]) == 3
    assert artifacts(client, base) == before
    action = f"{base}/changes/{change['id']}"
    assert client.post(action + "/apply").json()["status"] == "applied"
    after = artifacts(client, base)
    assert after["canvas"]["audience"] == "Старосты групп"
    assert after["canvas"]["problem"] == before["canvas"]["problem"]
    assert after["goals"]["goals"][1] == before["goals"]["goals"][1]
    assert after["goals"]["goals"][0]["assessment"] == {}
    assert after["backlog"]["items"][1]["id"] == "b2"
    assert client.post(action + "/apply").status_code == 409
    assert client.post(action + "/undo").json()["status"] == "undone"
    assert artifacts(client, base) == before
    assert client.post(action + "/undo").status_code == 409

def test_reject_keeps_artifacts(client, seeded, monkeypatch):
    base, source = seeded
    before = artifacts(client, base)
    change = propose(client, monkeypatch, base, source).json()
    url = f"{base}/changes/{change['id']}"
    assert client.post(url + "/reject").status_code == 200
    assert client.post(url + "/apply").status_code == 409
    assert artifacts(client, base) == before

@pytest.mark.parametrize("mutation", ["artifact", "source", "chat", "stage"])
def test_stale_package_cannot_overwrite_new_work(client, seeded, monkeypatch, mutation):
    base, source = seeded
    change = propose(client, monkeypatch, base, source).json()
    if mutation == "artifact":
        client.put(base + "/artifacts/canvas", json={"audience": "Новая аудитория"})
    elif mutation == "source":
        client.post(base + "/sources", json={"title": "P02", "text": "Новые данные"})
    elif mutation == "stage":
        client.post(base + "/stage/next")
    else:
        monkeypatch.setattr(llm, "chat_json", lambda _: {"reply": "Вопрос"})
        client.post(base + "/chat", json={"message": "Продолжим"})
    before_apply = artifacts(client, base)
    assert client.post(f"{base}/changes/{change['id']}/apply").status_code == 409
    assert artifacts(client, base) == before_apply

def test_undo_refuses_to_erase_work_after_application(client, seeded, monkeypatch):
    base, source = seeded
    change = propose(client, monkeypatch, base, source).json()
    url = f"{base}/changes/{change['id']}"
    assert client.post(url + "/apply").status_code == 200
    client.put(base + "/artifacts/canvas", json={"value": "Новая ценность"})
    before = artifacts(client, base)
    assert client.post(url + "/undo").status_code == 409
    assert artifacts(client, base) == before

@pytest.mark.parametrize("bad", ["quote", "source", "duplicate", "schema", "delete", "envelope"])
def test_invalid_batch_has_no_partial_effects(client, seeded, monkeypatch, bad):
    base, source = seeded
    data = proposal(source)
    if bad == "quote":
        data["changes"][2]["citations"][0]["quote"] = "Несуществующая цитата"
    elif bad == "source":
        data["changes"][2]["citations"][0]["source_id"] = 9999
    elif bad == "duplicate":
        data["changes"][2] = deepcopy(data["changes"][0])
    elif bad == "schema":
        data["changes"][2]["patch"] = {"items": "Не список"}
    elif bad == "delete":
        data["changes"][2]["patch"] = {"items": []}
    else:
        data = {"summary": "Ответ", "changes": "oops"}
    before = artifacts(client, base)
    assert propose(client, monkeypatch, base, source, data).status_code == 503
    assert artifacts(client, base) == before
    assert client.get(base + "/changes").json() == []

def test_foreign_and_simulated_sources_are_rejected(client, seeded, monkeypatch):
    base, source = seeded
    other = client.post("/projects", json={"name": "Other"}).json()["id"]
    foreign = client.post(f"/projects/{other}/sources", json={"title": "Secret", "text": "Other project"}).json()
    simulation = client.post(base + "/sources", json={"title": "Training", "text": "Not evidence", "kind": "simulation"}).json()
    for selected in [foreign, simulation, {"id": 9999}]:
        assert client.post(base + "/changes", json={"message": "Use it", "source_ids": [selected["id"]]}).status_code == 422
    change = propose(client, monkeypatch, base, source).json()
    assert client.post(f"/projects/{other}/changes/{change['id']}/apply").status_code == 404

def test_empty_proposal_is_question_not_applyable(client, seeded, monkeypatch):
    base, source = seeded
    change = propose(client, monkeypatch, base, source, {"summary": "Как часто это бывает?", "changes": []}).json()
    assert client.post(f"{base}/changes/{change['id']}/apply").status_code == 409

def test_undo_removes_artifact_created_by_package(client, project, monkeypatch):
    base = f"/projects/{project}"
    source = client.post(base + "/sources", json={"title": "P01", "text": "Бронирую оборудование для всей группы."}).json()
    data = proposal(source)
    data["changes"] = data["changes"][:1]
    change = propose(client, monkeypatch, base, source, data).json()
    url = f"{base}/changes/{change['id']}"
    assert client.post(url + "/apply").status_code == 200
    assert "canvas" in artifacts(client, base)
    assert client.post(url + "/undo").status_code == 200
    assert "canvas" not in artifacts(client, base)
