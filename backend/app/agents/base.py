import json
import logging
from dataclasses import dataclass, field

from pydantic import ValidationError

from app import llm
from app.config import KNOWLEDGE_DIR, PROMPTS_DIR
from app.schemas import ARTIFACT_SCHEMAS, Mode

log = logging.getLogger(__name__)


@dataclass
class ProjectContext:
    project_name: str
    members: list[dict]  # [{name, role}]
    artifacts: dict[str, dict]  # тип артефакта -> данные
    history: list[dict]  # [{role, content}] — чат текущего этапа / подшага
    hint_level: int = 0  # ступень подсказки из последнего ответа тренера


@dataclass
class AgentResult:
    reply: str
    artifact: dict | None = None
    ready_for_next: bool = False
    hint_level: int = 0


def load_prompt(name: str) -> str:
    return (PROMPTS_DIR / name).read_text(encoding="utf-8").strip()


def load_knowledge(name: str) -> str:
    path = KNOWLEDGE_DIR / name
    if not path.exists():
        log.warning("Нет файла с выжимкой: %s", path)
        return ""
    return path.read_text(encoding="utf-8").strip()


class BaseAgent:
    stage: str
    substep: str | None = None
    prompt_file: str
    knowledge_files: list[str] = []
    artifact_type: str | None = None  # какой артефакт обновляет агент; по умолчанию — свой этап

    def __init__(self) -> None:
        if self.artifact_type is None:
            self.artifact_type = self.stage

    # ---------- сборка промпта ----------

    def system_prompt(self, ctx: ProjectContext, mode: Mode) -> str:
        parts = [load_prompt("_common.md"), load_prompt(self.prompt_file)]
        parts += [k for k in map(load_knowledge, self.knowledge_files) if k]
        parts.append(load_prompt(f"modes/{mode}.md"))
        parts.append(self.context_block(ctx))
        parts.append(self.output_block(ctx))
        return "\n\n---\n\n".join(parts)

    def context_block(self, ctx: ProjectContext) -> str:
        members = "\n".join(f"- {m['name']} — {m['role'] or 'роль не указана'}" for m in ctx.members)
        artifacts = json.dumps(ctx.artifacts, ensure_ascii=False, indent=2) if ctx.artifacts else "пока нет"
        return (
            f"# Проект «{ctx.project_name}»\n\n"
            f"## Команда\n{members or 'участники не указаны'}\n\n"
            f"## Артефакты проекта\n```json\n{artifacts}\n```"
        )

    def output_block(self, ctx: ProjectContext) -> str:
        schema = ARTIFACT_SCHEMAS.get(self.artifact_type)
        schema_json = json.dumps(schema.model_json_schema(), ensure_ascii=False) if schema else "{}"
        return (
            load_prompt("_output.md")
            .replace("{artifact_schema}", schema_json)
            .replace("{hint_level}", str(ctx.hint_level))
        )

    # ---------- запуск ----------

    def run(self, ctx: ProjectContext, message: str, mode: Mode) -> AgentResult:
        messages = [
            {"role": "system", "content": self.system_prompt(ctx, mode)},
            *ctx.history,
            {"role": "user", "content": message},
        ]
        data = llm.chat_json(messages)
        if data is None:
            # JSON не получился и после повтора — отвечаем без обновления артефакта
            return AgentResult(reply=llm.chat(messages), hint_level=ctx.hint_level)
        return self.parse(data, ctx)

    def parse(self, data: dict, ctx: ProjectContext) -> AgentResult:
        artifact = None
        if isinstance(data.get("artifact"), dict) and self.artifact_type in ARTIFACT_SCHEMAS:
            try:
                artifact = ARTIFACT_SCHEMAS[self.artifact_type].model_validate(data["artifact"]).model_dump()
            except ValidationError as e:
                log.warning("Артефакт %s не прошёл схему: %s", self.artifact_type, e)

        try:
            hint_level = min(max(int(data.get("hint_level", ctx.hint_level)), 0), 3)
        except (TypeError, ValueError):
            hint_level = ctx.hint_level

        # Готовность подтверждает и модель, и проверка в коде
        current = artifact if artifact is not None else ctx.artifacts.get(self.artifact_type, {})
        ready = bool(data.get("ready_for_next", False)) and self.meets_criteria(current)

        return AgentResult(
            reply=str(data.get("reply") or "…"),
            artifact=artifact,
            ready_for_next=ready,
            hint_level=hint_level,
        )

    def meets_criteria(self, artifact: dict) -> bool:
        """Формальная проверка артефакта по методике. Агенты этапов переопределяют."""
        return True
