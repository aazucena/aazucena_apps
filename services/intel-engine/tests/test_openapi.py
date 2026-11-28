import importlib
import json

import pytest
from fastapi.testclient import TestClient

from conftest import ENGINE_DIR


def test_committed_spec_matches_the_app():
    import main

    committed = json.loads((ENGINE_DIR / "openapi.json").read_text())
    assert main.app.openapi() == committed, "openapi.json is stale: run .venv-tests/bin/python export_openapi.py"


@pytest.fixture
def app_in(monkeypatch):
    """Rebuild main.app under a given ENGINE_ENV, restoring the development app afterwards."""
    import main

    def build(env):
        monkeypatch.setenv("ENGINE_ENV", env)
        return importlib.reload(main).app

    yield build
    monkeypatch.setenv("ENGINE_ENV", "development")
    importlib.reload(main)


def test_docs_routes_are_off_in_production(app_in):
    client = TestClient(app_in("production"))  # no context manager: the lifespan never runs
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404, path


def test_docs_routes_are_on_in_development(app_in):
    client = TestClient(app_in("development"))
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200


def test_production_is_the_default(app_in, monkeypatch):
    import main

    monkeypatch.delenv("ENGINE_ENV", raising=False)
    client = TestClient(importlib.reload(main).app)
    assert client.get("/docs").status_code == 404
