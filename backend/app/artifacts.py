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


def usm_story_ids(data: dict) -> set[str]:
    return {
        story["id"]
        for activity in data.get("activities", [])
        for step in activity.get("steps", [])
        for story in step.get("stories", [])
        if story.get("id")
    }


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


def validate_sprint_against_backlog(
    sprint_data: dict,
    backlog_data: dict | None,
    current_sprint_data: dict | None = None,
) -> None:
    item_ids = sprint_data.get("item_ids", [])
    if not item_ids:
        return
    backlog_items = (backlog_data or {}).get("items", [])
    by_id = {item["id"]: item for item in backlog_items if item.get("id")}
    previous_ids = set((current_sprint_data or {}).get("item_ids", []))
    for item_id in item_ids:
        item = by_id.get(item_id)
        if item is None:
            raise ArtifactError(
                f"Задача «{item_id}» не найдена в бэклоге. В спринт можно включать только существующие задачи бэклога."
            )
        if item.get("priority") == "wont":
            raise ArtifactError(
                f"Задача «{item_id}» имеет приоритет wont и не должна попадать в спринт."
            )
        if item.get("status") == "done" and item_id not in previous_ids:
            raise ArtifactError(
                f"Задача «{item_id}» уже выполнена (done) и не должна добавляться в новый спринт."
            )


def is_operational_backlog_update(before: dict, after: dict) -> bool:
    """True when only operational execution fields (status, dod_checks) changed on existing items."""
    operational = {"status", "dod_checks"}
    old_items = normalize("backlog", before)["items"] if before else []
    new_items = after.get("items", [])
    if not old_items or len(old_items) != len(new_items):
        return False
    strip = lambda items: [{k: v for k, v in item.items() if k not in operational} for item in items]
    return strip(old_items) == strip(new_items)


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


def _fill_existing_usm_fields(current: dict, patch_activities: list) -> list:
    """Fill omitted title/release on existing USM activities, steps, and stories matched by id."""
    old_activities = {a["id"]: a for a in current.get("activities", []) if isinstance(a, dict) and a.get("id")}
    old_steps = {
        s["id"]: s
        for a in old_activities.values()
        for s in a.get("steps", [])
        if isinstance(s, dict) and s.get("id")
    }
    old_stories = {
        st["id"]: st
        for s in old_steps.values()
        for st in s.get("stories", [])
        if isinstance(st, dict) and st.get("id")
    }
    merged_activities = []
    for act in patch_activities:
        if not isinstance(act, dict):
            merged_activities.append(act)
            continue
        act_copy = deepcopy(act)
        old_act = old_activities.get(act_copy.get("id"))
        if old_act and "title" not in act_copy:
            act_copy["title"] = old_act.get("title", "")
        if isinstance(act_copy.get("steps"), list):
            new_steps = []
            for step in act_copy["steps"]:
                if not isinstance(step, dict):
                    new_steps.append(step)
                    continue
                step_copy = deepcopy(step)
                old_step = old_steps.get(step_copy.get("id"))
                if old_step and "title" not in step_copy:
                    step_copy["title"] = old_step.get("title", "")
                if isinstance(step_copy.get("stories"), list):
                    new_stories = []
                    for story in step_copy["stories"]:
                        if not isinstance(story, dict):
                            new_stories.append(story)
                            continue
                        story_copy = deepcopy(story)
                        old_story = old_stories.get(story_copy.get("id"))
                        if old_story:
                            if "title" not in story_copy:
                                story_copy["title"] = old_story.get("title", "")
                            if "release" not in story_copy:
                                story_copy["release"] = old_story.get("release", 1)
                        new_stories.append(story_copy)
                    step_copy["stories"] = new_stories
                new_steps.append(step_copy)
            act_copy["steps"] = new_steps
        merged_activities.append(act_copy)
    return merged_activities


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
    if type_ == "usm" and isinstance(patch.get("activities"), list):
        result["activities"] = _fill_existing_usm_fields(current, patch["activities"])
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
        if from_agent:
            old_story_ids = usm_story_ids(current)
            if not old_story_ids.issubset(usm_story_ids(normalized)):
                raise ArtifactError(
                    "Нельзя молча удалить существующие истории USM. Сохраните их ID; неактуальные истории перенесите в более поздний релиз."
                )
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
