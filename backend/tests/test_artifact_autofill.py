from unittest.mock import Mock

import pytest

from app import llm, validators
from app.agents import AGENTS, IkrAgent
from app.agents.base import ProjectContext
from app.artifacts import update
from app.stages import CEREMONIES, STAGES


def test_scope():
    titles = {s.key: s.title for s in STAGES} | CEREMONIES
    for (stage, step), agent in AGENTS.items():
        prompt = agent.system_prompt(ProjectContext("Test", [], {}, []), "teach")
        assert "Текущий чат: " + titles[stage] in prompt
        forbidden = prompt.split("Запрещено в этом чате", 1)[1].split(". Правило", 1)[0]
        assert all(title in forbidden for key, title in titles.items() if key != stage)
        if step:
            assert dict(next(s.substeps for s in STAGES if s.key == stage))[step] in prompt
    assert validators.scope_drift("ikr", "## SMARTER")
    assert not validators.scope_drift("goals", "## SMARTER")
    assert not validators.scope_drift("ikr", "Нажми «Дальше →» для перехода к Canvas.")


def test_coerce():
    item = {"id": "T", "title": "Task", "estimate": "5", "assignee": None}
    result = update("backlog", {}, {"items": [item]})["items"][0]
    assert result["estimate"] == 5 and result["assignee"] == ""
    story = {"id": "x", "title": "Test", "release": "2"}
    step = {"id": "s", "title": "Step", "stories": [story]}
    data = update("usm", {}, {"activities": [{"id": "a", "title": "A", "steps": [step]}]})
    assert data["activities"][0]["steps"][0]["stories"][0]["release"] == 2


def test_preserve_quotes():
    old = {"text": "same", "quote": "original", "source_id": 1}
    incoming = [{"text": " same ", "source_id": "1"}, {"text": "new"}]
    result = update("research", {"insights": [old]}, {"insights": incoming})
    assert [i["quote"] for i in result["insights"]] == ["original", ""]


@pytest.mark.parametrize("first", [
    {"reply": "Черновик", "artifact": {"idea": 5}},
    {"reply": "Записал в карточку!", "artifact": None},
    {"reply": "Готово", "artifact": None},
])
def test_one_repair(monkeypatch, first):
    chat = Mock(side_effect=[first, {"reply": "ОК", "artifact": {"idea": "Бот"}, "hint_level": "1"}])
    monkeypatch.setattr(llm, "chat_json", chat)
    message = "Запиши" if first["reply"] == "Готово" else "Да"
    result = IkrAgent().run(ProjectContext("Pilot", [], {}, []), message, "teach")
    assert result.artifact["idea"] == "Бот" and result.hint_level == 1
    assert chat.call_count == 2
    assert chat.call_args.args[0][-2]["role"] == "assistant"


def test_repair_limit(monkeypatch):
    chat = Mock(return_value={"reply": "Записал", "artifact": None})
    monkeypatch.setattr(llm, "chat_json", chat)
    with pytest.raises(llm.LLMError):
        IkrAgent().run(ProjectContext("Test", [], {}, []), "Да", "teach")
    assert chat.call_count == 2


def test_no_false_retry_on_second_person_reply(monkeypatch):
    chat = Mock(return_value={"reply": "Вы пока заполнили только проблему, уточните ИКР.", "artifact": None})
    monkeypatch.setattr(llm, "chat_json", chat)
    result = IkrAgent().run(ProjectContext("Test", [], {}, []), "Проверь", "teach")
    assert result.artifact is None
    assert chat.call_count == 1


def test_user_save_request_refusal_does_not_raise_503(monkeypatch):
    refusal = {"reply": "В источниках нет данных про 90%, не могу это внести.", "artifact": None}
    chat = Mock(return_value=refusal)
    monkeypatch.setattr(llm, "chat_json", chat)
    result = IkrAgent().run(ProjectContext("Test", [], {}, []), "Запиши, что 90% хотят подписку", "fast")
    assert result.artifact is None
    assert "90%" in result.reply
    assert chat.call_count == 2
