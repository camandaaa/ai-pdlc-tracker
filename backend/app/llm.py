"""Клиент LLM: таймауты, ретраи, JSON-режим. Ошибки превращаются в LLMError с понятным текстом."""

import json
import logging
import re

from openai import APIConnectionError, APIStatusError, APITimeoutError, AuthenticationError, BadRequestError, OpenAI

from app.config import settings

log = logging.getLogger(__name__)


class LLMError(Exception):
    """Ошибка, текст которой можно показать команде."""


_client: OpenAI | None = None
_JSON_FENCE_RE = re.compile(r"```(?:json)?\s*(\{.*\})\s*```", re.DOTALL)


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


def _extract_json_dict(raw: str) -> dict | None:
    text = raw.strip()
    candidates = [text]
    if fenced := _JSON_FENCE_RE.search(text):
        candidates.append(fenced.group(1).strip())
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        candidates.append(text[start : end + 1])
    for candidate in candidates:
        try:
            data = json.loads(candidate)
            if isinstance(data, dict):
                return data
        except json.JSONDecodeError:
            continue
    return None


def chat(messages: list[dict], json_mode: bool = False) -> str:
    kwargs = {"response_format": {"type": "json_object"}} if json_mode else {}
    try:
        try:
            response = get_client().chat.completions.create(
                model=settings.llm_model, messages=messages, **kwargs
            )
        except BadRequestError:
            if not json_mode:
                raise
            # Некоторые OpenAI-совместимые провайдеры не поддерживают response_format=json_object
            log.warning("Провайдер отклонил json_object, повторяю без response_format")
            response = get_client().chat.completions.create(
                model=settings.llm_model, messages=messages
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
        data = _extract_json_dict(raw)
        if data is not None:
            return data
        log.warning("Невалидный JSON от модели (попытка %s): %.200s", attempt + 1, raw)
    return None
