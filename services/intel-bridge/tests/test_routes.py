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
    assert body["monitors"] == {"cms": {"status": "DOWN", "latency_ms": 3}}
    assert body["last_cycle_at"].endswith("Z")


def test_health_before_the_first_cycle(client):
    body = client.get("/health").json()
    assert body["last_cycle_at"] is None and body["monitors"] == {}


LEAKY = "ConnectError: clickhouse.railway.internal:8123 user dashboard_viewer <script>alert(1)</script>"


def test_status_page_lists_every_monitor(app, client):
    app.state.last_results = {
        "cms": CheckResult("cms", "DOWN", 3, LEAKY),
        "redis": CheckResult("redis", "UP", 1, "PONG"),
    }
    html = client.get("/status").text
    assert "cms" in html and "redis" in html and "DOWN" in html


def test_public_pages_never_show_check_messages(app, client):
    # Messages carry internal hostnames and raw errors: they go to ClickHouse (behind the
    # dashboard login) and to the logs, never to the bridge's public pages.
    app.state.last_results = {"clickhouse": CheckResult("clickhouse", "DOWN", 3, LEAKY)}
    for path in ("/status", "/health"):
        text = client.get(path).text
        assert "railway.internal" not in text and "dashboard_viewer" not in text and "alert(1)" not in text, path


def test_status_page_loads_nothing_external(client):
    html = client.get("/status").text
    assert "cdn.tailwindcss.com" not in html
    assert "<script src" not in html
    assert 'http-equiv="refresh"' in html


def test_health_is_degraded_when_every_forward_fails(app, client):
    # A wrong ingest key or URL: the bridge runs but nothing reaches the status page.
    app.state.forwarder.failed = 3
    assert client.get("/health").json()["status"] == "DEGRADED"


def test_health_is_degraded_when_forwards_stopped_succeeding(app, client):
    app.state.forwarder.failed = 2
    app.state.forwarder.last_ok_at = time.time() - 3 * app.state.settings.heartbeat_interval
    assert client.get("/health").json()["status"] == "DEGRADED"


def test_health_is_up_with_a_recent_success_despite_failures(app, client):
    app.state.forwarder.failed = 1
    app.state.forwarder.last_ok_at = time.time() - 10
    assert client.get("/health").json()["status"] == "UP"


def test_health_is_up_with_nothing_forwarded_yet(client):
    assert client.get("/health").json()["status"] == "UP"
