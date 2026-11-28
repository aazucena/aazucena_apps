"""intel-bridge: forwards pulses to the analytics ingest route and watches health."""

import asyncio
import hmac
import os
import time
from contextlib import asynccontextmanager
from typing import Any, Dict, Optional

import clickhouse_connect
import httpx
import redis
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

from config import Settings, load_settings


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
    status: str
    latency_ms: Optional[int] = 0
    error_count: Optional[int] = 0
    message: Optional[str] = ""


def create_app(settings: Settings, *, run_heartbeat: bool = True) -> FastAPI:
    stats: Dict[str, Any] = {
        "start_time": time.time(),
        "events_processed": 0,
        "last_event_at": None,
        "errors": 0,
        "external_services": {"redis": "UNKNOWN", "clickhouse": "UNKNOWN"},
    }

    def forward_to_analytics(payload: Dict[str, Any]) -> None:
        if not settings.ingest_url:
            return
        try:
            httpx.post(settings.ingest_url, json=payload, headers={"x-secret-key": settings.ingest_secret}, timeout=5)
            stats["events_processed"] += 1
            stats["last_event_at"] = time.time()
        except Exception as e:
            print(f"❌ [Intel-Bridge] Ingest failed: {e}")
            stats["errors"] += 1

    # Interim watchdog (replaced by the MONITORS checks): Redis and ClickHouse pings.
    clients: Dict[str, Any] = {}

    async def check_external_services() -> None:
        redis_host = os.getenv("REDIS_HOST", "")
        ch_host = os.getenv("CLICKHOUSE_HOST", "")
        if redis_host:
            try:
                if "redis" not in clients:
                    clients["redis"] = redis.Redis(
                        host=redis_host, port=int(os.getenv("REDIS_PORT", 6379)),
                        password=settings.redis_password, socket_timeout=2,
                    )
                ok = clients["redis"].ping()
                stats["external_services"]["redis"] = "UP" if ok else "DOWN"
                forward_to_analytics({"type": "system_integrity", "service": "redis-cache",
                                      "status": "UP" if ok else "DOWN", "message": "Redis ping"})
            except Exception as e:
                clients.pop("redis", None)
                stats["external_services"]["redis"] = "DOWN"
                forward_to_analytics({"type": "system_integrity", "service": "redis-cache",
                                      "status": "DOWN", "message": f"Redis Error: {e}"})
        if ch_host:
            try:
                if "clickhouse" not in clients:
                    clients["clickhouse"] = clickhouse_connect.get_client(
                        host=ch_host, port=int(os.getenv("CLICKHOUSE_PORT", 8123)),
                        username=settings.clickhouse_user, password=settings.clickhouse_password,
                        secure=settings.clickhouse_secure, connect_timeout=2,
                    )
                ok = clients["clickhouse"].ping()
                stats["external_services"]["clickhouse"] = "UP" if ok else "DOWN"
                forward_to_analytics({"type": "system_integrity", "service": "clickhouse-olap",
                                      "status": "UP" if ok else "DOWN", "message": "ClickHouse ping"})
            except Exception as e:
                clients.pop("clickhouse", None)
                stats["external_services"]["clickhouse"] = "DOWN"
                forward_to_analytics({"type": "system_integrity", "service": "clickhouse-olap",
                                      "status": "DOWN", "message": f"Clickhouse Error: {e}"})

    async def heartbeat() -> None:
        while True:
            try:
                uptime = int(time.time() - stats["start_time"])
                forward_to_analytics({
                    "type": "system_integrity", "service": "intel-bridge", "status": "UP", "latency_ms": 0,
                    "message": f"Uptime: {uptime}s | Events: {stats['events_processed']}",
                })
                await check_external_services()
            except Exception as e:
                print(f"❌ [Intel-Bridge] Heartbeat failed: {e}")
            await asyncio.sleep(settings.heartbeat_interval)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        task = asyncio.create_task(heartbeat()) if run_heartbeat else None
        yield
        if task:
            task.cancel()

    app = FastAPI(title="AAZUCENA_INTEL_BRIDGE", lifespan=lifespan)
    app.state.settings = settings
    app.state.stats = stats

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

    @app.post("/pulse/ai")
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
        background_tasks.add_task(forward_to_analytics, payload)
        return {"status": "queued", "agent": event.agent_name}

    @app.post("/pulse/health")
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
        background_tasks.add_task(forward_to_analytics, payload)
        return {"status": "queued", "service": event.service}

    @app.get("/health")
    async def health():
        return {
            "status": "UP",
            "uptime": int(time.time() - stats["start_time"]),
            "processed": stats["events_processed"],
            "service": "intel-bridge",
        }

    @app.get("/")
    async def root():
        return RedirectResponse(url="/status")

    @app.get("/status", response_class=HTMLResponse)
    async def status_ui():
        bridge_stats = app.state.stats
        uptime = int(time.time() - bridge_stats["start_time"])
        last_active = "NEVER"
        if bridge_stats["last_event_at"]:
            last_active = time.strftime('%H:%M:%S', time.localtime(bridge_stats["last_event_at"]))

        return f"""
        <html>
            <head>
                <title>Intel Bridge Status</title>
                <script src="https://cdn.tailwindcss.com"></script>
                <meta http-equiv="refresh" content="5">
            </head>
            <body class="bg-zinc-950 text-zinc-100 font-mono p-12 min-h-screen flex items-center justify-center">
                <div class="w-full max-w-2xl border border-zinc-800 rounded-[2rem] p-10 bg-zinc-900/50 shadow-2xl backdrop-blur-xl">
                    <div class="flex items-center justify-between mb-10">
                        <div>
                            <h1 class="text-3xl font-black tracking-tighter text-white uppercase italic">AAZUCENA<span class="text-emerald-500">_INTEL_BRIDGE</span></h1>
                            <p class="text-[10px] font-bold text-zinc-500 uppercase tracking-[0.3em] mt-2">Python Telemetry Node</p>
                        </div>
                        <div class="w-3 h-3 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_#10b981]"></div>
                    </div>

                    <div class="grid grid-cols-2 gap-8 mb-10">
                        <div class="p-6 bg-black/40 rounded-2xl border border-zinc-800">
                            <p class="text-zinc-500 text-[9px] uppercase font-black tracking-widest mb-2">System Uptime</p>
                            <p class="text-4xl font-black tracking-tight">{uptime}<span class="text-sm text-zinc-600 ml-1">s</span></p>
                        </div>
                        <div class="p-6 bg-black/40 rounded-2xl border border-zinc-800">
                            <p class="text-zinc-500 text-[9px] uppercase font-black tracking-widest mb-2">Events Pulsed</p>
                            <p class="text-4xl font-black tracking-tight text-emerald-400">{bridge_stats['events_processed']}</p>
                        </div>
                    </div>

                    <div class="flex flex-col gap-4">
                        <div class="flex justify-between items-center text-xs text-zinc-400 py-3 border-b border-zinc-800/50">
                            <span class="font-bold uppercase tracking-wider">Redis Cache</span>
                            <span class="font-mono { 'text-emerald-500' if bridge_stats['external_services']['redis'] == 'UP' else 'text-rose-500' }">{bridge_stats['external_services']['redis']}</span>
                        </div>
                        <div class="flex justify-between items-center text-xs text-zinc-400 py-3 border-b border-zinc-800/50">
                            <span class="font-bold uppercase tracking-wider">ClickHouse OLAP</span>
                            <span class="font-mono { 'text-emerald-500' if bridge_stats['external_services']['clickhouse'] == 'UP' else 'text-rose-500' }">{bridge_stats['external_services']['clickhouse']}</span>
                        </div>
                        <div class="flex justify-between items-center text-xs text-zinc-400 py-3 border-b border-zinc-800/50">
                            <span class="font-bold uppercase tracking-wider">Last Pulse</span>
                            <span class="font-mono">{last_active}</span>
                        </div>
                        <div class="flex justify-between items-center text-xs text-zinc-400 py-3">
                            <span class="font-bold uppercase tracking-wider">Error Count</span>
                            <span class={f"font-mono {'text-rose-500 font-bold' if bridge_stats['errors'] > 0 else 'text-zinc-600'}"}>{bridge_stats['errors']}</span>
                        </div>
                    </div>
                </div>
            </body>
        </html>
        """

    return app


app = create_app(load_settings(os.environ))
