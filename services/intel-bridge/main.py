"""intel-bridge: forwards pulses to the analytics ingest route and watches health."""

import asyncio
import hmac
from datetime import datetime, timezone
import os
import time
from contextlib import asynccontextmanager
from typing import Any, Dict, Literal, Optional

import clickhouse_connect
import httpx
import redis
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, field_validator

from checks import Clients, heartbeat_loop, run_cycle
from status_page import render_status
from config import Settings, load_settings
from forwarder import Forwarder
from monitors import SERVICE_IDS, Monitor


# --- SCHEMAS ---
class AiTelemetryEvent(BaseModel):
    agent_name: str
    model: str
    input_tokens: int
    output_tokens: int
    latency_ms: int
    context: Optional[str] = "python_runtime"


class SystemIntegrityEvent(BaseModel):
    service: str
    status: Literal["UP", "DEGRADED", "DOWN"]
    latency_ms: Optional[int] = 0
    error_count: Optional[int] = 0
    message: Optional[str] = ""

    @field_validator("service")
    @classmethod
    def canonical_service(cls, value: str) -> str:
        if value not in SERVICE_IDS:
            raise ValueError(f"service must be one of {', '.join(SERVICE_IDS)}")
        return value


def create_app(settings: Settings, *, run_heartbeat: bool = True) -> FastAPI:
    started_at = time.time()
    http = httpx.AsyncClient()
    forwarder = Forwarder(http, settings.ingest_url, settings.ingest_secret)
    forward = forwarder.forward

    def build_clients(http: httpx.AsyncClient) -> Clients:
        cache: Dict[str, Any] = {}

        def redis_for(monitor: Monitor):
            if monitor.id not in cache:
                cache[monitor.id] = redis.Redis(
                    host=monitor.host, port=monitor.port, password=settings.redis_password,
                    socket_timeout=monitor.timeout_s, socket_connect_timeout=monitor.timeout_s,
                )
            return cache[monitor.id]

        def clickhouse_for(monitor: Monitor):
            if monitor.id not in cache:
                cache[monitor.id] = clickhouse_connect.get_client(
                    host=monitor.host, port=monitor.port, username=settings.clickhouse_user,
                    password=settings.clickhouse_password, secure=settings.clickhouse_secure,
                    connect_timeout=monitor.timeout_s,
                )
            return cache[monitor.id]

        return Clients(http=http, redis_for=redis_for, clickhouse_for=clickhouse_for,
                       on_reset=lambda monitor_id: cache.pop(monitor_id, None))

    async def one_cycle(clients: Clients) -> None:
        uptime = int(time.time() - started_at)
        results = await run_cycle(
            settings.monitors, clients, forward,
            self_message=f"Uptime: {uptime}s | Forwarded: {forwarder.forwarded} | Failed: {forwarder.failed}",
        )
        app.state.last_results = {r.service: r for r in results}
        app.state.last_cycle_at = time.time()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        clients = build_clients(http)
        task = None
        if run_heartbeat:
            task = asyncio.create_task(heartbeat_loop(lambda: one_cycle(clients), settings.heartbeat_interval))
        yield
        if task:
            task.cancel()
        await http.aclose()

    docs = settings.is_development  # live docs only in development; openapi.json is committed
    app = FastAPI(
        title="AAZUCENA_INTEL_BRIDGE",
        summary="Forwards pulses to the analytics ingest route and owns health checks.",
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    app.state.settings = settings
    app.state.forwarder = forwarder
    app.state.last_results = {}
    app.state.last_cycle_at = None

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Bridge-Secret"],
    )

    async def verify_bridge_secret(request: Request) -> None:
        """Open only in development with no secret set; otherwise a constant-time compare."""
        if settings.is_development and not settings.inbound_secret:
            return
        given = request.headers.get("X-Bridge-Secret", "")
        if not hmac.compare_digest(given.encode(), settings.inbound_secret.encode()):
            raise HTTPException(status_code=401, detail="Unauthorized")

    secret_note = (
        "Send the shared secret in the `X-Bridge-Secret` header (the caller's `INTEL_BRIDGE_SECRET`, "
        "the bridge's `BRIDGE_INBOUND_SECRET`); a missing or wrong secret is a 401. "
    )

    @app.post(
        "/pulse/ai",
        summary="Report one AI inference",
        description=secret_note + "The event is forwarded to the analytics ingest route as an `ai_event`.",
    )
    async def pulse_ai(event: AiTelemetryEvent, background_tasks: BackgroundTasks,
                       _: None = Depends(verify_bridge_secret)):
        payload = {
            "type": "ai_event",
            "agent_name": event.agent_name,
            "model": event.model,
            "input_tokens": event.input_tokens,
            "output_tokens": event.output_tokens,
            "latency_ms": event.latency_ms,
            "form_type": event.context,
            "sessionId": "intel_bridge_runtime",
        }
        background_tasks.add_task(forward, payload)
        return {"status": "queued", "agent": event.agent_name}

    @app.post(
        "/pulse/health",
        summary="Report a service's health",
        description=secret_note
        + "`service` must be a canonical id: "
        + ", ".join(SERVICE_IDS)
        + ". `status` is UP, DEGRADED or DOWN. Anything else is a 422.",
    )
    async def pulse_health(event: SystemIntegrityEvent, background_tasks: BackgroundTasks,
                           _: None = Depends(verify_bridge_secret)):
        payload = {
            "type": "system_integrity",
            "service": event.service,
            "status": event.status,
            "latency_ms": event.latency_ms,
            "error_count": event.error_count,
            "message": event.message,
        }
        background_tasks.add_task(forward, payload)
        return {"status": "queued", "service": event.service}

    def iso(ts: Optional[float]) -> Optional[str]:
        return None if ts is None else datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    @app.get("/health")
    async def health():
        return {
            "status": "UP",
            "service": "intel-bridge",
            "uptime_s": int(time.time() - started_at),
            "forwarded": forwarder.forwarded,
            "failed": forwarder.failed,
            "last_cycle_at": iso(app.state.last_cycle_at),
            # Status and latency only: messages carry internal hosts and raw errors (logs and ClickHouse keep them).
            "monitors": {
                sid: {"status": r.status, "latency_ms": r.latency_ms} for sid, r in app.state.last_results.items()
            },
        }

    @app.get("/")
    async def root():
        return RedirectResponse(url="/status")

    @app.get("/status", response_class=HTMLResponse)
    async def status_ui():
        return render_status(
            results=list(app.state.last_results.values()),
            uptime_s=int(time.time() - started_at),
            forwarded=forwarder.forwarded,
            failed=forwarder.failed,
            last_cycle=iso(app.state.last_cycle_at),
        )

    return app


app = create_app(load_settings(os.environ))
