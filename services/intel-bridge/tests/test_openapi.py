import json

from fastapi.testclient import TestClient

from conftest import BRIDGE_DIR
from main import create_app


def test_committed_spec_matches_the_app(make_settings):
    app = create_app(make_settings(), run_heartbeat=False)
    committed = json.loads((BRIDGE_DIR / "openapi.json").read_text())
    assert app.openapi() == committed, "openapi.json is stale: run .venv/bin/python export_openapi.py"


def test_spec_documents_the_pulse_contract(make_settings):
    spec = create_app(make_settings(), run_heartbeat=False).openapi()
    assert {"/pulse/health", "/pulse/ai"} <= set(spec["paths"])
    for path in ("/pulse/health", "/pulse/ai"):
        assert "X-Bridge-Secret" in spec["paths"][path]["post"]["description"]
    assert "intel-engine" in spec["paths"]["/pulse/health"]["post"]["description"]


def test_docs_routes_are_off_in_production(make_settings):
    client = TestClient(create_app(make_settings(env="production", inbound_secret="s"), run_heartbeat=False))
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404, path


def test_docs_routes_are_on_in_development(make_settings):
    client = TestClient(create_app(make_settings(), run_heartbeat=False))
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200
