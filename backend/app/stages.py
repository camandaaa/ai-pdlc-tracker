"""Порядок этапов PDLC. Единственный источник правды для бэка и фронта."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Stage:
    key: str
    title: str
    substeps: list[tuple[str, str]] = field(default_factory=list)  # (key, title)


STAGES: list[Stage] = [
    Stage("ikr", "ИКР"),
    Stage("goals", "Цели SMARTER"),
    Stage("canvas", "Canvas"),
    Stage(
        "research",
        "Исследование",
        [
            ("plan", "План"),
            ("questions", "Вопросы интервью"),
            ("respondent", "Тренажёр"),
            ("synthesis", "Разбор результатов"),
        ],
    ),
    Stage("usm", "User Story Map"),
    Stage("backlog", "Бэклог"),
    Stage("sprint", "Спринт"),
]

STAGE_KEYS = [s.key for s in STAGES]
CEREMONIES = {"daily": "Daily", "demo": "Demo", "retro": "Retro"}


def get_stage(key: str) -> Stage:
    for stage in STAGES:
        if stage.key == key:
            return stage
    raise KeyError(key)


def first_substep(stage_key: str) -> str | None:
    stage = get_stage(stage_key)
    return stage.substeps[0][0] if stage.substeps else None


def next_position(stage_key: str, substep: str | None) -> tuple[str, str | None] | None:
    """Следующий подшаг внутри этапа, иначе следующий этап. None — дальше некуда."""
    stage = get_stage(stage_key)
    keys = [k for k, _ in stage.substeps]
    if substep in keys and keys.index(substep) + 1 < len(keys):
        return stage_key, keys[keys.index(substep) + 1]

    idx = STAGE_KEYS.index(stage_key)
    if idx + 1 >= len(STAGES):
        return None
    next_key = STAGE_KEYS[idx + 1]
    return next_key, first_substep(next_key)
