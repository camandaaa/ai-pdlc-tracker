from app import llm
from app.agents.base import ProjectContext
from app.agents.ikr import IkrAgent
from app.agents.planning import PlanningAgent
from app.agents.research import ResearchAgent
from app.agents.sprint import SprintAgent
from app.agents.usm import UsmAgent


def _ctx(artifacts=None, members=None):
    return ProjectContext("Pilot", members or [], artifacts or {}, [])


def test_ikr_antipattern_blocks_solution_wording_in_ikr(monkeypatch):
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": "Отлично, переходим дальше!",
            "artifact": {
                "problem": "Долго согласовывать оборудование",
                "ikr": "Сделаем мобильное приложение для студентов",
                "idea": "Приложение для бронирования",
            },
            "ready_for_next": True,
            "hint_level": 0,
        },
    )
    res = IkrAgent().run(_ctx(), "Вот наш ИКР", "teach")
    assert not res.ready_for_next
    assert "описана реализация" in res.reply


def test_leading_question_detector_blocks_unflagged_leading_question(monkeypatch):
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": "Вопросы готовы.",
            "artifact": {
                "questions": [
                    {"text": "Вы бы пользовались нашим ботом каждый день?", "issue": None},
                ]
            },
            "ready_for_next": True,
            "hint_level": 0,
        },
    )
    res = ResearchAgent("questions").run(_ctx(), "Проверь вопросы", "teach")
    assert not res.ready_for_next
    assert "наводящий или гипотетический" in res.reply


def test_usm_tech_layer_detector_blocks_non_user_steps(monkeypatch):
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": "Карта готова.",
            "artifact": {
                "mvp_release": 1,
                "activities": [
                    {
                        "id": "a1",
                        "title": "Разработка",
                        "steps": [
                            {"id": "s1", "title": "Бэкенд API", "stories": [{"id": "st1", "title": "Сделать ручку", "release": 1}]},
                            {"id": "s2", "title": "Фронтенд", "stories": [{"id": "st2", "title": "Сделать форму", "release": 1}]},
                        ],
                    }
                ],
            },
            "ready_for_next": True,
            "hint_level": 0,
        },
    )
    res = UsmAgent().run(_ctx(), "Собери карту", "fast")
    assert not res.ready_for_next
    assert "технические слои" in res.reply


def test_backlog_all_must_detector_blocks_fake_prioritization(monkeypatch):
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": "Бэклог готов.",
            "artifact": {
                "items": [
                    {"id": f"b{i}", "title": f"Задача {i}", "priority": "must"}
                    for i in range(1, 5)
                ]
            },
            "ready_for_next": True,
            "hint_level": 0,
        },
    )
    res = PlanningAgent("backlog").run(_ctx(), "Всё Must", "fast")
    assert not res.ready_for_next
    assert "помечены как Must" in res.reply


def test_sprint_unowned_agent_blocks_when_team_has_members(monkeypatch):
    ctx = _ctx(
        artifacts={
            "backlog": {
                "items": [{"id": "b1", "title": "Форма", "priority": "must", "executor": "agent", "assignee": ""}]
            }
        },
        members=[{"name": "Никита", "role": "Dev"}],
    )
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": "Спринт готов.",
            "artifact": {"goal": "Проверить форму к пятнице", "item_ids": ["b1"]},
            "ready_for_next": True,
            "hint_level": 0,
        },
    )
    res = SprintAgent().run(ctx, "Берём b1", "fast")
    assert not res.ready_for_next
    assert "владелец-человек" in res.reply


def test_secret_and_pii_detectors_flag_leaks(monkeypatch):
    monkeypatch.setattr(
        llm,
        "chat_json",
        lambda _: {
            "reply": "Используй ключ sk-AbCdEfGhIjKlMnOpQrStUvWxYz1234 и напиши на test@example.com",
            "artifact": {"problem": "Очереди", "ikr": "Без очередей", "idea": "Бот"},
            "ready_for_next": True,
            "hint_level": 0,
        },
    )
    res = IkrAgent().run(_ctx(), "Тест", "fast")
    assert not res.ready_for_next
    assert "API-ключ или токен" in res.reply
    assert "email или телефон" in res.reply


def test_research_plan_meets_criteria_requires_persona():
    agent = ResearchAgent("plan")
    without_persona = {
        "hypotheses": [{"text": "Старосты бронируют группой", "status": "open"}],
        "respondents": "6 старост",
        "persona": {"name": "", "description": ""},
    }
    assert not agent.meets_criteria(without_persona)
    with_persona = {
        **without_persona,
        "persona": {"name": "Иван, староста", "description": "Собирает заявки группы"},
    }
    assert agent.meets_criteria(with_persona)


def test_gatekeeper_runs_only_on_ready_for_next_and_can_reject(monkeypatch):
    # Case 1: ready_for_next=False -> only 1 LLM call (no Gatekeeper overhead)
    calls = []

    def one_call(messages):
        calls.append(messages)
        return {
            "reply": "Давайте уточним проблему.",
            "artifact": {"problem": "Очереди", "ikr": "", "idea": ""},
            "ready_for_next": False,
            "hint_level": 0,
        }

    monkeypatch.setattr(llm, "chat_json", one_call)
    res = IkrAgent().run(_ctx(), "Проблема в очередях", "teach")
    assert not res.ready_for_next
    assert len(calls) == 1

    # Case 2: ready_for_next=True -> Gatekeeper runs and rejects weak artifact
    seq = iter(
        [
            {
                "reply": "Всё готово!",
                "artifact": {
                    "problem": "Всем неудобно",
                    "ikr": "Всё идеально работает само",
                    "idea": "Крутой сервис",
                },
                "ready_for_next": True,
                "hint_level": 0,
            },
            {
                "passed": False,
                "issues": [
                    {
                        "criterion": "Конкретность проблемы",
                        "evidence": "Всем неудобно",
                        "reason": "Не указан конкретный сегмент пользователей и ситуация.",
                    }
                ],
            },
        ]
    )
    monkeypatch.setattr(llm, "chat_json", lambda _: next(seq))
    rejected = IkrAgent().run(_ctx(), "Готово", "fast")
    assert not rejected.ready_for_next
    assert "Конкретность проблемы" in rejected.reply
    assert "Всем неудобно" in rejected.reply

    # Case 3: ready_for_next=True -> Gatekeeper passes -> stays ready
    seq_ok = iter(
        [
            {
                "reply": "Отличный ИКР!",
                "artifact": {
                    "problem": "Студенты тратят 15 минут на согласование оборудования",
                    "ikr": "Нужный комплект зарезервирован к началу пары без переписки",
                    "idea": "Автобронирование комплекта по расписанию лаборатории",
                },
                "ready_for_next": True,
                "hint_level": 0,
            },
            {"passed": True, "issues": []},
        ]
    )
    monkeypatch.setattr(llm, "chat_json", lambda _: next(seq_ok))
    accepted = IkrAgent().run(_ctx(), "Готово", "fast")
    assert accepted.ready_for_next
    assert "Проверка по методике" not in accepted.reply
