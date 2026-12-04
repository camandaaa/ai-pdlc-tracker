from copy import deepcopy
import pytest
from app import llm
from app.agents.ikr import IkrAgent
from app.agents.goals import GoalsAgent, CRITERIA
from app.agents.research import ResearchAgent
from app.agents.base import ProjectContext
from app.artifacts import update, normalize, ArtifactError

def ctx(artifacts=None, sources=None):
    return ProjectContext("Pilot", [], artifacts or {}, [], sources=sources or [])

def envelope(artifact=None, **extra):
    return {"reply": "Готово", "artifact": artifact, "ready_for_next": False, "hint_level": 0, **extra}

def test_partial_artifact_keeps_existing_fields():
    old = {"problem": "Очереди", "ikr": "Без очередей", "idea": "Форма"}
    assert IkrAgent().parse(envelope({"idea": "Бот"}), ctx({"ikr": old})).artifact == {**old, "idea": "Бот"}

@pytest.mark.parametrize("data", [
    None, [], {}, {"reply": 123}, envelope(ready_for_next="false"),
    envelope(hint_level=4), envelope(hint_level=True), envelope(unknown=True),
    envelope({"problem": 15}), envelope({"unknown": "value"}),
])
def test_bad_envelope_is_rejected_without_raw_output(data):
    with pytest.raises(llm.LLMError):
        IkrAgent().parse(data, ctx())

def test_invalid_json_does_not_fall_back_to_raw_model_text(monkeypatch):
    monkeypatch.setattr(llm, "chat_json", lambda _: None)
    with pytest.raises(llm.LLMError, match="Данные не изменены"):
        IkrAgent().run(ctx(), "Помоги", "teach")

def test_failed_chat_writes_neither_messages_nor_artifacts(client, project, monkeypatch):
    client.put(f"/projects/{project}/artifacts/ikr", json={"problem": "Сохранить"})
    monkeypatch.setattr(llm, "chat_json", lambda _: envelope({"problem": []}))
    response = client.post(f"/projects/{project}/chat", json={"message": "Измени"})
    assert response.status_code == 503
    assert client.get(f"/projects/{project}/messages?stage=ikr").json() == []
    assert client.get(f"/projects/{project}/artifacts/ikr").json()["problem"] == "Сохранить"

def test_partial_chat_and_manual_update(client, project, monkeypatch):
    url = f"/projects/{project}/artifacts/ikr"
    client.put(url, json={"problem": "Очереди", "ikr": "Без очередей"})
    monkeypatch.setattr(llm, "chat_json", lambda _: envelope({"idea": "Бот"}))
    assert client.post(f"/projects/{project}/chat", json={"message": "Предлагаю бота"}).status_code == 200
    assert client.get(url).json() == {"problem": "Очереди", "ikr": "Без очередей", "idea": "Бот"}
    assert len(client.get(f"/projects/{project}/messages?stage=ikr").json()) == 2

def test_stable_ids_and_preservation_of_collection_items():
    old = normalize("goals", {"goals": [{"text": "Первая"}, {"text": "Вторая", "id": ""}]})
    assert old == normalize("goals", old)
    assert all(g["id"] for g in old["goals"])
    with pytest.raises(ArtifactError):
        update("goals", old, {"goals": [old["goals"][0]]})
    with pytest.raises(ArtifactError):
        update("backlog", {}, {"items": [{"id": "1", "title": "a"}, {"id": "1", "title": "b"}]})
    with pytest.raises(ArtifactError):
        update("research", {"insights": [{"text": "a"}]}, {"insights": [{"text": "b"}]})

def test_seven_true_flags_alone_do_not_make_goals_ready():
    goals = {"goals": [{"text": x, "criteria": {k: True for k in CRITERIA}} for x in ["Успех", "Всё хорошо"]]}
    assert not GoalsAgent().meets_criteria(goals)

@pytest.mark.parametrize("review", [None, {"goals": []}, {"goals": [{"id": "wrong", "assessment": {}}]}])
def test_reviewer_failure_downgrades_scores(monkeypatch, review):
    goals = normalize("goals", {"goals": [{"text": "Успех", "criteria": {k: True for k in CRITERIA}}]})
    monkeypatch.setattr(llm, "chat_json", lambda _: review)
    result = GoalsAgent().assess(goals, ctx())
    assert not any(result["goals"][0]["criteria"].values())

def test_reviewer_requires_verbatim_evidence(monkeypatch):
    goals = normalize("goals", {"goals": [{"id": "g1", "text": "Снизить время с 10 до 5 минут"}]})
    checks = {k: {"status": "pass", "evidence": "Несуществующая цитата", "reason": "Проверено"} for k in CRITERIA}
    checks["measurable"]["evidence"] = "с 10 до 5 минут"
    monkeypatch.setattr(llm, "chat_json", lambda _: {"goals": [{"id": "g1", "assessment": checks}]})
    result = GoalsAgent().assess(goals, ctx())["goals"][0]
    assert result["criteria"]["measurable"]
    assert not result["criteria"]["achievable"]

def test_independent_reviewer_does_not_receive_generator_flags(monkeypatch):
    goals = normalize("goals", {"goals": [{"text": "Результат", "criteria": {k: True for k in CRITERIA}}]})
    def review(messages):
        assert '"criteria"' not in messages[1]["content"]
        return None
    monkeypatch.setattr(llm, "chat_json", review)
    GoalsAgent().assess(goals, ctx())

@pytest.mark.parametrize("kind,quote,valid", [
    ("real", "Бронирую для группы", True),
    ("simulation", "Бронирую для группы", False),
    ("real", "Выдуманная цитата", False),
])
def test_research_uses_only_real_exact_quotes(kind, quote, valid):
    context = ctx(sources=[{"id": 1, "kind": kind, "text": "Бронирую для группы", "title": "P01"}])
    data = envelope({"hypotheses": [{"text": "Есть спрос", "status": "confirmed"}],
                     "insights": [{"text": "Групповая заявка", "source_id": 1, "quote": quote}]})
    if valid:
        result = ResearchAgent("synthesis").parse(data, context)
        assert result.artifact["hypotheses"][0]["status"] == "open"
    else:
        with pytest.raises(llm.LLMError):
            ResearchAgent("synthesis").parse(data, context)

def test_simulated_interview_never_saves_research():
    result = ResearchAgent("respondent").parse(envelope({"insights": [{"text": "Ложный спрос"}]}), ctx())
    assert result.artifact is None and not result.ready_for_next

def test_stage_change_during_chat_rejects_stale_response(client, project, monkeypatch):
    def model(_):
        assert client.post(f"/projects/{project}/stage/next").status_code == 200
        return envelope({"idea": "Поздний ответ"})
    monkeypatch.setattr(llm, "chat_json", model)
    response = client.post(f"/projects/{project}/chat", json={"message": "Думай"})
    assert response.status_code == 409
    assert client.get(f"/projects/{project}/messages?stage=ikr").json() == []
