"""Conservative artifact updates shared by chat, manual edits and change sets."""
from copy import deepcopy
from uuid import NAMESPACE_URL, uuid5

from app.schemas import ARTIFACT_SCHEMAS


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


def update(type_: str, current: dict, patch: dict) -> dict:
    """Omitted object fields survive. Existing collection entries cannot silently disappear."""
    schema = ARTIFACT_SCHEMAS[type_]
    if unknown := set(patch) - set(schema.model_fields):
        raise ArtifactError(f"Неизвестные поля: {', '.join(sorted(unknown))}")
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
            if len(ids) != len(set(ids)):
                raise ArtifactError("Идентификаторы должны быть уникальными")
            if not set(old_by_id).issubset(ids):
                raise ArtifactError("Нельзя молча удалить существующие цели или задачи. Сохраните их ID; ненужные задачи пометьте wont.")
            result[collection] = [merge_objects(old_by_id.get(x.get("id"), {}), x) for x in incoming]
        elif any(item not in incoming for item in previous):
            raise ArtifactError("Сохраните ранее полученные наблюдения")
    return normalize(type_, result)
