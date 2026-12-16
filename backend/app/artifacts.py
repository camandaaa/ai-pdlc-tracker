"""Conservative artifact updates shared by chat, manual edits and change sets."""
from copy import deepcopy
from typing import get_args, get_origin
from uuid import NAMESPACE_URL, uuid5

from app.schemas import ARTIFACT_SCHEMAS, ArtifactModel


class ArtifactError(ValueError):
    pass


def normalize(type_: str, data: dict) -> dict:
    result = ARTIFACT_SCHEMAS[type_].model_validate(deepcopy(data)).model_dump()
    if type_ == "goals":
        for i, goal in enumerate(result["goals"]):
            if not goal["id"]:
                goal["id"] = str(uuid5(NAMESPACE_URL, f"goal:{i}:{goal['text']}"))
    return result


def merge_objects(old: dict, patch: dict) -> dict:
    result = deepcopy(old)
    for key, value in patch.items():
        result[key] = merge_objects(result[key], value) if isinstance(value, dict) and isinstance(result.get(key), dict) else deepcopy(value)
    return result


def _validate_usm(data: dict) -> None:
    if data.get("mvp_release", 1) < 1:
        raise ArtifactError("Номер релиза MVP должен быть >= 1")
    activity_ids: set[str] = set()
    step_ids: set[str] = set()
    story_ids: set[str] = set()
    for activity in data.get("activities", []):
        aid = str(activity.get("id", "")).strip()
        if not aid or aid in activity_ids:
            raise ArtifactError("ID активностей должны быть непустыми и уникальными")
        activity_ids.add(aid)
        for step in activity.get("steps", []):
            sid = str(step.get("id", "")).strip()
            if not sid or sid in step_ids:
                raise ArtifactError("ID шагов должны быть непустыми и уникальными")
            step_ids.add(sid)
            for story in step.get("stories", []):
                stid = str(story.get("id", "")).strip()
                if not stid or stid in story_ids:
                    raise ArtifactError("ID историй должны быть непустыми и уникальными")
                story_ids.add(stid)
                if story.get("release", 1) < 1:
                    raise ArtifactError("Номер релиза истории должен быть >= 1")


def _validate_backlog(data: dict) -> None:
    for item in data["items"]:
        if item["executor"] != "agent" or item["status"] != "done":
            continue
        if not all(item["dod_checks"].values()):
            raise ArtifactError("Агентскую задачу нельзя перевести в «Готово», пока не отмечены все 4 пункта DoD "
                                "(проверка diff, тесты, ручная проверка, нет секретов/ПДн).")
        if not item["assignee"].strip():
            raise ArtifactError("У агентской задачи должен быть назначен владелец-человек до закрытия.")


def _validate_sprint(data: dict) -> None:
    item_ids = data.get("item_ids", [])
    cleaned = [str(x).strip() for x in item_ids]
    if any(not x for x in cleaned) or len(cleaned) != len(set(cleaned)):
        raise ArtifactError("ID задач в спринте должны быть непустыми и уникальными")


def _coerce_patch(type_: str, patch: dict) -> dict:
    """Only repair unambiguous schema defaults. Unknown keys still reach strict validation."""
    def coerce(annotation, value, default=None):
        if get_origin(annotation) is list:
            if value is None:
                return []
            if isinstance(value, list):
                return [coerce(get_args(annotation)[0], item) for item in value]
        if annotation is str and default == "" and value is None:
            return ""
        if annotation in (int, int | None) and isinstance(value, str):
            if annotation == int | None and not value.strip():
                return None
            if value.strip().isdecimal() and len(value.strip()) < 20:
                return int(value)
        if isinstance(annotation, type) and issubclass(annotation, ArtifactModel) and isinstance(value, dict):
            fields = annotation.model_fields
            return {k: coerce(fields[k].annotation, v, fields[k].default) if k in fields else v
                    for k, v in value.items()}
        return value

    return coerce(ARTIFACT_SCHEMAS[type_], patch)


def update(type_: str, current: dict, patch: dict, *, from_agent: bool = False) -> dict:
    """Omitted object fields survive. Existing collection entries cannot silently disappear."""
    schema = ARTIFACT_SCHEMAS[type_]
    if unknown := set(patch) - set(schema.model_fields):
        raise ArtifactError(f"Неизвестные поля: {', '.join(sorted(unknown))}")
    patch = _coerce_patch(type_, patch)
    result = merge_objects(current, patch)
    collections = {"goals": "goals", "backlog": "items", "research": "insights"}
    collection = collections.get(type_)
    if collection and collection in patch:
        previous = current.get(collection, [])
        incoming = patch[collection]
        if not isinstance(incoming, list) or not all(isinstance(item, dict) for item in incoming):
            raise ArtifactError("Ожидался список")
        if type_ in {"goals", "backlog"}:
            old_by_id = {x["id"]: x for x in previous if x.get("id")}
            ids = [x.get("id") for x in incoming if isinstance(x, dict) and x.get("id")]
            if any(not isinstance(x.get("id", ""), str) for x in incoming):
                raise ArtifactError("ID должен быть строкой")
            if len(ids) != len(set(ids)):
                raise ArtifactError("Идентификаторы должны быть уникальными")
            if not set(old_by_id).issubset(ids):
                raise ArtifactError("Нельзя молча удалить существующие цели или задачи. Сохраните их ID; ненужные задачи пометьте wont.")
            result[collection] = [merge_objects(old_by_id.get(x.get("id"), {}), x) for x in incoming]
    normalized = normalize(type_, result)
    if type_ == "research" and "insights" in patch:
        def key(item):
            return item.get("source_id"), item["text"].strip()

        previous = normalize(type_, current)["insights"]
        known = {key(item) for item in previous}
        if not known.issubset(map(key, normalized["insights"])):
            raise ArtifactError("Сохраните ранее полученные наблюдения")
        # Never overwrite previously verified interview quotes with a paraphrase.
        normalized["insights"] = previous + [i for i in normalized["insights"] if key(i) not in known]
    if type_ == "usm":
        _validate_usm(normalized)
    elif type_ == "backlog":
        if from_agent:
            # A generated patch cannot sign off its own review, including via change sets.
            old_checks = {item["id"]: item["dod_checks"] for item in normalize(type_, current)["items"]}
            for item in normalized["items"]:
                checks = old_checks.get(item["id"], {})
                if any(value != checks.get(key, False) for key, value in item["dod_checks"].items()):
                    raise ArtifactError("Только человек может менять отметки DoD. Сохрани прежние значения.")
        _validate_backlog(normalized)
    elif type_ == "sprint":
        _validate_sprint(normalized)
    return normalized
