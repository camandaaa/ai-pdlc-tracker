from sqlmodel import Session, create_engine, select
from app import models
from app.models import Project, Artifact, ProjectVersion
from app.orchestrator import get_artifacts

def test_additive_migration_keeps_legacy_data_and_stable_goal_ids(monkeypatch):
    engine = create_engine("sqlite://")
    Project.__table__.create(engine)
    Artifact.__table__.create(engine)
    with Session(engine) as session:
        project = Project(name="Legacy")
        session.add(project)
        session.flush()
        project_id = project.id
        original = {"goals": [{"text": "Первая цель"}, {"text": "Вторая цель"}]}
        session.add(Artifact(project_id=project_id, type="goals", data=original))
        session.commit()
    monkeypatch.setattr(models, "engine", engine)
    models.init_db()
    models.init_db()
    with Session(engine) as session:
        assert session.get(ProjectVersion, project_id).revision == 0
        assert session.exec(select(Artifact)).first().data == original
        first = get_artifacts(session, project_id)
        second = get_artifacts(session, project_id)
        assert first == second
        assert all(g["id"] for g in first["goals"]["goals"])
    engine.dispose()
