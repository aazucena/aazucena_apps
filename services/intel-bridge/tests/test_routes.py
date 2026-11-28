import time

import pytest
from fastapi.testclient import TestClient

from checks import CheckResult
from main import create_app


@pytest.fixture
def app(make_settings):
    return create_app(make_settings(), run_heartbeat=False)


@pytest.fixture
def client(app):
    return TestClient(app)


def test_pulse_health_rejects_legacy_name(client):
    r = client.post("/pulse/health", json={"service": "strapi-cms", "status": "UP"})
    assert r.status_code == 422
    assert "cms" in r.text


def test_pulse_health_rejects_unknown_status(client):
    r = client.post("/pulse/health", json={"service": "cms", "status": "OK"})
    assert r.status_code == 422
    assert "DEGRADED" in r.text


def test_pulse_health_accepts_a_canonical_pulse(client):
    r = client.post("/pulse/health", json={"service": "intel-engine", "status": "DEGRADED", "message": "slow"})
    assert r.status_code == 200 and r.json()["service"] == "intel-engine"


def test_health_reports_counters_and_last_cycle(app, client):
    app.state.last_results = {"cms": CheckResult("cms", "DOWN", 3, "HTTP 500")}
    app.state.last_cycle_at = time.time()
    body = client.get("/health").json()
    assert body["status"] == "UP" and body["service"] == "intel-bridge"
    assert {"uptime_s", "forwarded", "failed", "last_cycle_at", "monitors"} <= set(body)
    assert body["monitors"] == {"cms": {"status": "DOWN", "message": "HTTP 500"}}
    assert body["last_cycle_at"].endswith("Z")


def test_health_before_the_first_cycle(client):
    body = client.get("/health").json()
    assert body["last_cycle_at"] is None and body["monitors"] == {}


def test_status_page_lists_every_monitor_and_escapes(app, client):
    app.state.last_results = {
        "cms": CheckResult("cms", "DOWN", 3, "<script>alert(1)</script>"),
        "redis": CheckResult("redis", "UP", 1, "PONG"),
    }
    html = client.get("/status").text
    assert "cms" in html and "redis" in html
    assert "&lt;script&gt;" in html and "<script>alert" not in html


def test_status_page_loads_nothing_external(client):
    html = client.get("/status").text
    assert "cdn.tailwindcss.com" not in html
    assert "<script src" not in html
    assert 'http-equiv="refresh"' in html
