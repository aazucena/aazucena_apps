import asyncio
import time

import httpx
import pytest

import checks
from checks import CheckResult, Clients, heartbeat_loop, run_check, run_cycle, to_payload
from monitors import Monitor

HTTP = Monitor(id="cms", check="http", url="http://cms/_health", timeout_s=1)
JSON = Monitor(id="portfolio", check="http_json", url="http://p/api/health", timeout_s=1)
REDIS = Monitor(id="redis", check="redis", host="r", port=6379, timeout_s=1)
CH = Monitor(id="clickhouse", check="clickhouse", host="ch", port=8123, timeout_s=1, expect_migration="V010")


class FakeRedis:
    def __init__(self, result=True, error=None):
        self.result, self.error = result, error

    def ping(self):
        if self.error:
            raise self.error
        return self.result


class FakeClickHouse:
    def __init__(self, ping=True, version="V010", error=None):
        self._ping, self.version, self.error = ping, version, error
        self.queries = []

    def ping(self):
        return self._ping

    def query(self, sql):
        self.queries.append(sql)
        if self.error:
            raise self.error
        return type("R", (), {"result_rows": [[self.version]]})()


def make_clients(handler=None, redis=None, clickhouse=None):
    handler = handler or (lambda request: httpx.Response(204))
    resets = []
    clients = Clients(
        http=httpx.AsyncClient(transport=httpx.MockTransport(handler)),
        redis_for=lambda m: redis if not callable(redis) or isinstance(redis, FakeRedis) else redis(m),
        clickhouse_for=lambda m: clickhouse if not callable(clickhouse) or isinstance(clickhouse, FakeClickHouse) else clickhouse(m),
        on_reset=resets.append,
    )
    return clients, resets


def check(monitor, **kw):
    clients, resets = make_clients(**kw)
    return asyncio.run(run_check(monitor, clients)), resets


def test_http_204_is_up():
    result, _ = check(HTTP)
    assert (result.service, result.status) == ("cms", "UP")


def test_http_500_is_down_and_names_the_status():
    result, _ = check(HTTP, handler=lambda r: httpx.Response(500))
    assert result.status == "DOWN" and "500" in result.message


def test_http_slow_2xx_is_degraded(monkeypatch):
    monkeypatch.setattr(checks, "DEGRADED_LATENCY_MS", -1)
    result, _ = check(HTTP)
    assert result.status == "DEGRADED"


def test_http_timeout_is_down():
    def handler(request):
        raise httpx.ReadTimeout("slow", request=request)
    result, _ = check(HTTP, handler=handler)
    assert result.status == "DOWN" and "ReadTimeout" in result.message


def test_hanging_check_ends_at_its_timeout():
    async def handler(request):
        await asyncio.sleep(30)
    monitor = Monitor(id="cms", check="http", url="http://cms/_health", timeout_s=0.2)
    started = time.monotonic()
    result, _ = check(monitor, handler=handler)
    assert result.status == "DOWN"
    assert time.monotonic() - started < 1


def test_http_json_status_field_wins():
    result, _ = check(JSON, handler=lambda r: httpx.Response(200, json={"status": "DEGRADED"}))
    assert result.status == "DEGRADED"


def test_http_json_up_body_is_up():
    result, _ = check(JSON, handler=lambda r: httpx.Response(200, json={"status": "UP"}))
    assert result.status == "UP"


def test_http_json_invalid_body_is_down():
    result, _ = check(JSON, handler=lambda r: httpx.Response(200, text="<html>"))
    assert result.status == "DOWN" and "invalid JSON" in result.message


def test_redis_ping_false_is_down():
    result, _ = check(REDIS, redis=FakeRedis(result=False))
    assert result.status == "DOWN"


def test_redis_exception_is_down_and_resets_client():
    result, resets = check(REDIS, redis=FakeRedis(error=ConnectionError("refused")))
    assert result.status == "DOWN" and "refused" in result.message
    assert resets == ["redis"]


def test_clickhouse_ping_failure_is_down():
    result, resets = check(CH, clickhouse=FakeClickHouse(ping=False))
    assert result.status == "DOWN" and resets == ["clickhouse"]


def test_clickhouse_up_to_date_is_up():
    result, _ = check(CH, clickhouse=FakeClickHouse(version="V010"))
    assert result.status == "UP"


def test_clickhouse_pending_migration_is_degraded():
    client = FakeClickHouse(version="V009")
    result, _ = check(CH, clickhouse=client)
    assert result.status == "DEGRADED"
    assert "V009" in result.message and "V010" in result.message
    assert "analytics.schema_migrations" in client.queries[0]


def test_clickhouse_missing_record_is_degraded():
    error = Exception("Code: 60. DB::Exception: Unknown table expression identifier 'analytics.schema_migrations'. (UNKNOWN_TABLE)")
    result, _ = check(CH, clickhouse=FakeClickHouse(error=error))
    assert result.status == "DEGRADED" and "migrate.sh adopt" in result.message


def test_clickhouse_empty_record_is_degraded():
    result, _ = check(CH, clickhouse=FakeClickHouse(version=""))
    assert result.status == "DEGRADED" and "migrate.sh adopt" in result.message


def test_clickhouse_other_query_error_is_degraded():
    result, _ = check(CH, clickhouse=FakeClickHouse(error=Exception("ACCESS_DENIED")))
    assert result.status == "DEGRADED" and "ACCESS_DENIED" in result.message


def test_clickhouse_newer_than_expected_is_up_with_note():
    result, _ = check(CH, clickhouse=FakeClickHouse(version="V011"))
    assert result.status == "UP" and "V011" in result.message


def test_clickhouse_without_expectation_skips_the_query():
    client = FakeClickHouse()
    result, _ = check(Monitor(id="clickhouse", check="clickhouse", host="ch", port=8123), clickhouse=client)
    assert result.status == "UP" and client.queries == []


def run(monitors, clients):
    sent = []

    async def forward(payload):
        sent.append(payload)
        return True

    results = asyncio.run(run_cycle(monitors, clients, forward, self_message="uptime 1s"))
    return results, sent


def test_cycle_reports_bridge_first_then_one_row_per_monitor():
    clients, _ = make_clients(redis=FakeRedis())
    results, sent = run([HTTP, REDIS], clients)
    assert [p["service"] for p in sent] == ["intel-bridge", "cms", "redis"]
    assert all(p["type"] == "system_integrity" for p in sent)
    assert sent[0]["status"] == "UP" and sent[0]["message"] == "uptime 1s"
    assert [r.service for r in results] == ["intel-bridge", "cms", "redis"]


def test_cycle_turns_an_unexpected_exception_into_down():
    def broken(monitor):
        raise RuntimeError("factory exploded")
    clients, _ = make_clients(clickhouse=broken)
    _, sent = run([CH], clients)
    assert sent[1]["service"] == "clickhouse" and sent[1]["status"] == "DOWN"
    assert "factory exploded" in sent[1]["message"]


def test_cycle_checks_run_concurrently():
    async def handler(request):
        await asyncio.sleep(0.3)
        return httpx.Response(204)
    clients, _ = make_clients(handler=handler)
    started = time.monotonic()
    run([HTTP, Monitor(id="analytics", check="http", url="http://a/api/health", timeout_s=1)], clients)
    assert time.monotonic() - started < 0.5


def test_to_payload_shape():
    assert to_payload(CheckResult("cms", "UP", 12, "HTTP 204")) == {
        "type": "system_integrity", "service": "cms", "status": "UP", "latency_ms": 12, "message": "HTTP 204",
    }


def test_heartbeat_runs_a_cycle_before_sleeping(monkeypatch):
    calls, sleeps = [], []

    async def cycle():
        calls.append(1)

    async def fake_sleep(seconds):
        sleeps.append(seconds)
        raise asyncio.CancelledError

    monkeypatch.setattr(checks.asyncio, "sleep", fake_sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(heartbeat_loop(cycle, 300))
    assert calls == [1] and sleeps == [300]


def test_heartbeat_survives_a_failing_cycle(monkeypatch):
    sleeps = []

    async def cycle():
        raise RuntimeError("boom")

    async def fake_sleep(seconds):
        sleeps.append(seconds)
        raise asyncio.CancelledError

    monkeypatch.setattr(checks.asyncio, "sleep", fake_sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(heartbeat_loop(cycle, 300))
    assert sleeps == [300]


def test_cycle_logs_the_message_of_every_failing_check(caplog):
    import logging
    clients, _ = make_clients(handler=lambda r: httpx.Response(503))
    with caplog.at_level(logging.WARNING, logger="intel_bridge"):
        run([HTTP], clients)
    assert "cms" in caplog.text and "DOWN" in caplog.text and "HTTP 503" in caplog.text


def test_a_blocking_client_build_ends_at_the_timeout():
    # clickhouse_connect.get_client connects while it builds; a server that accepts
    # and never answers must not block the event loop or outlast timeout_s.
    def slow_build(monitor):
        time.sleep(1.5)
        return FakeClickHouse()

    clients, _ = make_clients(clickhouse=slow_build)
    monitor = Monitor(id="clickhouse", check="clickhouse", host="ch", port=8123, timeout_s=0.3)
    results, _ = run([monitor, HTTP], clients)
    by_id = {r.service: r for r in results}
    assert by_id["clickhouse"].status == "DOWN"
    assert by_id["clickhouse"].latency_ms < 1000
    assert by_id["cms"].status == "UP"


def test_production_clickhouse_client_uses_the_check_timeout(monkeypatch, make_settings):
    import checks as checks_module

    seen = {}
    monkeypatch.setattr(checks_module.clickhouse_connect, "get_client", lambda **kw: seen.update(kw) or object())
    clients = checks_module.production_clients(make_settings(clickhouse_password="pw"), httpx.AsyncClient())
    monitor = Monitor(id="clickhouse", check="clickhouse", host="ch", port=8123, timeout_s=4)
    first = clients.clickhouse_for(monitor)
    assert seen["connect_timeout"] == 4 and seen["send_receive_timeout"] == 4
    assert seen["username"] == "dashboard_viewer" and seen["host"] == "ch" and seen["port"] == 8123
    assert clients.clickhouse_for(monitor) is first  # cached
    clients.reset("clickhouse")
    assert clients.clickhouse_for(monitor) is not first


def test_production_redis_client_uses_the_check_timeout(monkeypatch, make_settings):
    import checks as checks_module

    seen = {}
    monkeypatch.setattr(checks_module.redis, "Redis", lambda **kw: seen.update(kw) or object())
    clients = checks_module.production_clients(make_settings(redis_password="pw"), httpx.AsyncClient())
    clients.redis_for(Monitor(id="redis", check="redis", host="r", port=6379, timeout_s=2))
    assert seen["socket_timeout"] == 2 and seen["socket_connect_timeout"] == 2 and seen["password"] == "pw"


def _many_monitors(count):
    return [Monitor(id=f"svc{i}", check="http", url=f"http://svc{i}/health", timeout_s=1) for i in range(count)]


def test_forwards_run_concurrently():
    async def handler(request):
        return httpx.Response(204)
    clients, _ = make_clients(handler=handler)
    sent = []

    async def slow_forward(payload):
        await asyncio.sleep(0.3)
        sent.append(payload["service"])
        return True

    started = time.monotonic()
    asyncio.run(run_cycle(_many_monitors(10), clients, slow_forward, self_message="uptime 1s"))
    assert time.monotonic() - started < 1.0
    assert len(sent) == 11


def test_a_failing_forward_does_not_stop_the_others(caplog):
    async def handler(request):
        return httpx.Response(204)
    clients, _ = make_clients(handler=handler)
    sent = []

    async def forward(payload):
        if payload["service"] == "svc1":
            raise RuntimeError("ingest exploded")
        sent.append(payload["service"])
        return True

    asyncio.run(run_cycle(_many_monitors(3), clients, forward, self_message="uptime 1s"))
    assert sorted(sent) == ["intel-bridge", "svc0", "svc2"]
    assert "forwarding svc1 failed" in caplog.text
