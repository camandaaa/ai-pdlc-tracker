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


def _validate_sprint(data: dict) -> None:
    item_ids = data.get("item_ids", [])
    cleaned = [str(x).strip() for x in item_ids]
    if any(not x for x in cleaned) or len(cleaned) != len(set(cleaned)):
        raise ArtifactError("ID задач в спринте должны быть непустыми и уникальными")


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
    normalized = normalize(type_, result)
    if type_ == "usm":
        _validate_usm(normalized)
    elif type_ == "sprint":
        _validate_sprint(normalized)
    return normalized
