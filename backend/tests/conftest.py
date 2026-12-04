import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine
from sqlalchemy.pool import StaticPool
from app.main import app, get_session
from app import llm

@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    def session_override():
        with Session(engine) as session:
            yield session
    app.dependency_overrides[get_session] = session_override
    # No application lifespan: the fixture owns an isolated database.
    yield TestClient(app)
    app.dependency_overrides.clear()
    engine.dispose()

@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("Tests must not call a live LLM")
    monkeypatch.setattr(llm, "chat", forbidden)

@pytest.fixture
def project(client):
    response = client.post("/projects", json={"name": "Equipment pilot", "members": []})
    assert response.status_code == 200
    return response.json()["id"]
