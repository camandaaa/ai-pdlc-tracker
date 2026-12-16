import pytest

from app.artifacts import ArtifactError, update
from app.agents import AGENTS
from app.agents.base import ProjectContext
from app.schemas import ARTIFACT_SCHEMAS


def test_context_per_stage():
    raw = "private" * 1500
    data = {k: {"sentinel": f"only-{k}"} for k in ARTIFACT_SCHEMAS}
    data["research"].update(persona={"name": "Persona"}, questions=["raw-question"])
    ctx = ProjectContext("Test", [], data, [], sources=[{"id": 1, "kind": "real", "title": "Interview", "text": raw}])
    for (stage, step), agent in AGENTS.items():
        block = agent.context_block(ctx)
        assert (raw in block) == (step == "synthesis")
        assert ("only-sprint" in block) == (stage in {"daily", "demo", "retro", "sprint"})
        assert ("only-usm" in block) == (stage in {"usm", "backlog"})
        if stage == "usm":
            assert "Persona" in block and "raw-question" not in block
    assert ctx.artifacts["research"]["questions"] == ["raw-question"]


def test_agent_completion(client, project):
    url = f"/projects/{project}/artifacts/backlog"
    task = dict(id="T", title="Task", executor="agent", status="done", assignee="Ada")
    assert client.put(url, json={"items": [task]}).status_code == 422
    checks = dict(diff_reviewed=True, tests_run=True, manual_check=True, no_secrets=True)
    for key in checks:
        task["dod_checks"] = {**checks, key: False}
        assert client.put(url, json={"items": [task]}).status_code == 422
    task["dod_checks"] = checks
    assert client.put(url, json={"items": [dict(task, assignee=" ")]}).status_code == 422
    assert client.get(url).json()["items"] == []
    assert client.put(url, json={"items": [task]}).status_code == 200
    assert client.get(url).json()["items"][0]["dod_checks"] == checks


def test_member_identity(client, project):
    url = f"/projects/{project}"
    member = client.put(url + "/members", json=[{"name": "A"}]).json()["members"][0]
    task = dict(title="Task", assignee_id=member["id"], assignee="A")
    items = [dict(task, id="1"), dict(task, id="2", status="done")]
    assert client.put(url + "/artifacts/backlog", json={"items": items}).status_code == 200
    member.update(name="B", role="Dev")
    renamed = client.put(url + "/members", json=[member]).json()
    assert renamed["members"] == [member]
    assert renamed["artifacts"]["backlog"]["items"][0]["assignee"] == "B"
    assert client.put(url + "/members", json=[member, member]).status_code == 422
    removed = client.put(url + "/members", json=[]).json()["artifacts"]["backlog"]["items"]
    assert [i["assignee"] for i in removed] == ["", "B"]
    assert all(i["assignee_id"] is None for i in removed)


def test_model_cannot_approve_its_own_work():
    task = dict(id="T", title="Task", executor="agent", status="doing", assignee="Ada")
    patch = {"items": [{"id": "T", "dod_checks": {"diff_reviewed": True}}]}
    with pytest.raises(ArtifactError, match="человек"):
        update("backlog", {"items": [task]}, patch, from_agent=True)
    approved = update("backlog", {"items": [task]}, patch)
    result = update("backlog", approved, {"items": [{"id": "T", "estimate": "5"}]}, from_agent=True)
    assert result["items"][0]["dod_checks"]["diff_reviewed"] is True
