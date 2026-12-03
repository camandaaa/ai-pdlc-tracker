"""Клиент LLM: таймауты, ретраи, JSON-режим. Ошибки превращаются в LLMError с понятным текстом."""

import json
import logging

from openai import APIConnectionError, APIStatusError, APITimeoutError, AuthenticationError, OpenAI

from app.config import settings

log = logging.getLogger(__name__)


class LLMError(Exception):
    """Ошибка, текст которой можно показать команде."""


_client: OpenAI | None = None


def get_client() -> OpenAI:
    global _client
    if not settings.llm_api_key:
        raise LLMError("Тренер не подключён к модели: в backend/.env не задан LLM_API_KEY.")
    if _client is None:
        _client = OpenAI(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            timeout=settings.llm_timeout,
            max_retries=2,  # сетевые сбои и 5xx клиент повторяет сам
        )
    return _client


def chat(messages: list[dict], json_mode: bool = False) -> str:
    kwargs = {"response_format": {"type": "json_object"}} if json_mode else {}
    try:
        response = get_client().chat.completions.create(
            model=settings.llm_model, messages=messages, **kwargs
        )
    except AuthenticationError as e:
        raise LLMError("Модель отклонила ключ доступа. Проверьте LLM_API_KEY.") from e
    except APITimeoutError as e:
        raise LLMError("Тренер думал слишком долго. Попробуйте отправить сообщение ещё раз.") from e
    except APIConnectionError as e:
        raise LLMError("Нет связи с моделью. Проверьте интернет и LLM_BASE_URL.") from e
    except APIStatusError as e:
        log.warning("LLM status error: %s", e)
        raise LLMError("Модель временно недоступна. Попробуйте чуть позже.") from e
    return response.choices[0].message.content or ""


def chat_json(messages: list[dict]) -> dict | None:
    """Ответ в JSON. Один повтор при невалидном JSON, потом None."""
    for attempt in range(2):
        raw = chat(messages, json_mode=True)
        try:
            data = json.loads(raw)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            pass
        log.warning("Невалидный JSON от модели (попытка %s): %.200s", attempt + 1, raw)
    return None
