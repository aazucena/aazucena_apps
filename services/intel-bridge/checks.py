"""Health checks and the heartbeat cycle.

Every monitor gets a row every cycle: UP, DEGRADED or DOWN. A failure is never
skipped, so a missing row on the status page can only mean the bridge is down.
"""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

import clickhouse_connect
import httpx
import redis

from config import Settings
from monitors import SELF_ID, Monitor

Status = Literal["UP", "DEGRADED", "DOWN"]
STATUSES: tuple[str, ...] = ("UP", "DEGRADED", "DOWN")
DEGRADED_LATENCY_MS = 2000
MIGRATIONS_SQL = "SELECT max(version) FROM analytics.schema_migrations"
NO_RECORD = "no migration record: run migrate.sh adopt"

log = logging.getLogger("intel_bridge")


@dataclass(frozen=True)
class CheckResult:
    service: str
    status: Status
    latency_ms: int
    message: str


@dataclass
class Clients:
    """What the checks talk through. Production caches one Redis and one
    ClickHouse client per monitor; `reset` drops one so the next cycle reconnects."""

    http: httpx.AsyncClient
    redis_for: Callable[[Monitor], Any]
    clickhouse_for: Callable[[Monitor], Any]
    on_reset: Callable[[str], None] = field(default=lambda _id: None)

    def reset(self, monitor_id: str) -> None:
        self.on_reset(monitor_id)


def production_clients(settings: Settings, http: httpx.AsyncClient) -> Clients:
    """Real Redis and ClickHouse clients, one per monitor, each bounded by the
    monitor's timeout on connect and on every request."""
    cache: dict[str, Any] = {}

    def redis_for(monitor: Monitor) -> Any:
        if monitor.id not in cache:
            cache[monitor.id] = redis.Redis(
                host=monitor.host,
                port=monitor.port,
                password=settings.redis_password,
                socket_timeout=monitor.timeout_s,
                socket_connect_timeout=monitor.timeout_s,
            )
        return cache[monitor.id]

    def clickhouse_for(monitor: Monitor) -> Any:
        if monitor.id not in cache:
            cache[monitor.id] = clickhouse_connect.get_client(
                host=monitor.host,
                port=monitor.port,
                username=settings.clickhouse_user,
                password=settings.clickhouse_password,
                secure=settings.clickhouse_secure,
                connect_timeout=monitor.timeout_s,
                send_receive_timeout=monitor.timeout_s,
            )
        return cache[monitor.id]

    return Clients(
        http=http,
        redis_for=redis_for,
        clickhouse_for=clickhouse_for,
        on_reset=lambda monitor_id: cache.pop(monitor_id, None),
    )


def to_payload(result: CheckResult) -> dict:
    return {
        "type": "system_integrity",
        "service": result.service,
        "status": result.status,
        "latency_ms": result.latency_ms,
        "message": result.message,
    }


def _ms(start: float) -> int:
    return int((time.monotonic() - start) * 1000)


def _slow(status: Status, latency_ms: int, message: str) -> tuple[Status, str]:
    if status == "UP" and latency_ms > DEGRADED_LATENCY_MS:
        return "DEGRADED", f"slow: {latency_ms} ms ({message})"
    return status, message


async def _http(monitor: Monitor, clients: Clients, start: float) -> CheckResult:
    try:
        response = await clients.http.get(monitor.url, timeout=monitor.timeout_s)
    except httpx.HTTPError as e:
        return CheckResult(monitor.id, "DOWN", _ms(start), f"{type(e).__name__}: {e}")
    latency = _ms(start)
    if not response.is_success:
        return CheckResult(monitor.id, "DOWN", latency, f"HTTP {response.status_code}")
    status: Status = "UP"
    message = f"HTTP {response.status_code}"
    if monitor.check == "http_json":
        try:
            body = response.json()
        except ValueError:
            return CheckResult(monitor.id, "DOWN", latency, f"HTTP {response.status_code}, invalid JSON")
        reported = body.get("status") if isinstance(body, dict) else None
        if reported in STATUSES and reported != "UP":
            status, message = reported, f"reports {reported}"
    status, message = _slow(status, latency, message)
    return CheckResult(monitor.id, status, latency, message)


async def _redis(monitor: Monitor, clients: Clients, start: float) -> CheckResult:
    try:
        # Build and ping in the worker thread: building may connect, and a blocked
        # build on the event loop would stall every other check and route.
        ok = await asyncio.to_thread(lambda: clients.redis_for(monitor).ping())
    except Exception as e:
        clients.reset(monitor.id)
        return CheckResult(monitor.id, "DOWN", _ms(start), f"{type(e).__name__}: {e}")
    if not ok:
        clients.reset(monitor.id)
        return CheckResult(monitor.id, "DOWN", _ms(start), "ping failed")
    status, message = _slow("UP", _ms(start), "PONG")
    return CheckResult(monitor.id, status, _ms(start), message)


async def _clickhouse(monitor: Monitor, clients: Clients, start: float) -> CheckResult:
    try:
        # get_client connects and queries the server while it builds, so it runs in
        # the worker thread with the ping (see _redis).
        client, ok = await asyncio.to_thread(lambda: _probe(clients.clickhouse_for(monitor)))
    except Exception as e:
        clients.reset(monitor.id)
        return CheckResult(monitor.id, "DOWN", _ms(start), f"{type(e).__name__}: {e}")
    if not ok:
        clients.reset(monitor.id)
        return CheckResult(monitor.id, "DOWN", _ms(start), "ping failed")
    latency = _ms(start)
    if not monitor.expect_migration:
        status, message = _slow("UP", latency, "ping ok")
        return CheckResult(monitor.id, status, latency, message)

    expected = monitor.expect_migration
    try:
        result = await asyncio.to_thread(client.query, MIGRATIONS_SQL)
        applied = (result.result_rows[0][0] if result.result_rows else "") or ""
    except Exception as e:
        text = str(e)
        if "UNKNOWN_TABLE" in text or "doesn't exist" in text:
            return CheckResult(monitor.id, "DEGRADED", latency, NO_RECORD)
        return CheckResult(monitor.id, "DEGRADED", latency, f"cannot read migrations: {text}")
    if not applied:
        return CheckResult(monitor.id, "DEGRADED", latency, NO_RECORD)
    if applied < expected:
        return CheckResult(
            monitor.id, "DEGRADED", latency, f"pending migrations: applied up to {applied}, expected {expected}"
        )
    if applied > expected:
        return CheckResult(monitor.id, "UP", latency, f"applied {applied} is newer than MONITORS expects ({expected})")
    status, message = _slow("UP", latency, f"migrations up to date ({applied})")
    return CheckResult(monitor.id, status, latency, message)


def _probe(client: Any) -> tuple[Any, bool]:
    return client, client.ping()


_CHECKS = {"http": _http, "http_json": _http, "redis": _redis, "clickhouse": _clickhouse}


async def run_check(monitor: Monitor, clients: Clients) -> CheckResult:
    start = time.monotonic()
    try:
        return await asyncio.wait_for(_CHECKS[monitor.check](monitor, clients, start), monitor.timeout_s)
    except asyncio.TimeoutError:
        if monitor.check in ("redis", "clickhouse"):
            clients.reset(monitor.id)
        return CheckResult(monitor.id, "DOWN", _ms(start), f"no answer within {monitor.timeout_s:g} s")


async def run_cycle(
    monitors: Sequence[Monitor],
    clients: Clients,
    forward: Callable[[dict], Awaitable[bool]],
    self_message: str,
) -> list[CheckResult]:
    """Report the bridge itself, then every monitor (checked concurrently)."""

    async def safe(monitor: Monitor) -> CheckResult:
        try:
            return await run_check(monitor, clients)
        except Exception as e:  # a bug in a check must still produce a row
            log.exception("check for %s failed", monitor.id)
            return CheckResult(monitor.id, "DOWN", 0, f"check failed: {e}")

    own = CheckResult(SELF_ID, "UP", 0, self_message)
    results = [own, *await asyncio.gather(*(safe(m) for m in monitors))]
    for result in results:
        if result.status != "UP":
            log.warning("%s is %s: %s", result.service, result.status, result.message)

    async def send(result: CheckResult) -> None:
        try:
            await forward(to_payload(result))
        except Exception:  # one failing forward must not stop the others
            log.exception("forwarding %s failed", result.service)

    await asyncio.gather(*(send(r) for r in results))
    return results


async def heartbeat_loop(cycle: Callable[[], Awaitable[None]], interval: int) -> None:
    """Run a cycle now, then every `interval` seconds. A failing cycle never stops the loop."""
    while True:
        try:
            await cycle()
        except Exception:
            log.exception("heartbeat cycle failed")
        await asyncio.sleep(interval)
