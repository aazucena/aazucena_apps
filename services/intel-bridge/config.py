"""Settings for intel-bridge, read once from the environment.

Outside development (BRIDGE_ENV defaults to production) the bridge refuses to
start without the pulse secret and the ingest target, so a misconfigured deploy
fails loudly in its log instead of running open or forwarding nowhere.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from monitors import Monitor

DEFAULT_CORS_ORIGINS = "http://localhost:3000,http://localhost:4321"
HEARTBEAT_MIN_S = 60
HEARTBEAT_MAX_S = 900  # the status page's window is 15 minutes
HEARTBEAT_DEFAULT_S = 300


class ConfigError(Exception):
    """The environment cannot run the bridge; the message names what to fix."""


@dataclass(frozen=True)
class Settings:
    env: str
    inbound_secret: str
    ingest_url: str
    ingest_secret: str
    cors_origins: tuple[str, ...]
    heartbeat_interval: int
    monitors: tuple["Monitor", ...]
    redis_password: str | None
    clickhouse_user: str
    clickhouse_password: str
    clickhouse_secure: bool

    @property
    def is_development(self) -> bool:
        return self.env == "development"


def _heartbeat(raw: str | None) -> int:
    if raw is None or raw == "":
        return HEARTBEAT_DEFAULT_S
    try:
        value = int(raw)
    except ValueError:
        raise ConfigError(f"HEARTBEAT_INTERVAL must be a whole number of seconds, got {raw!r}") from None
    if not HEARTBEAT_MIN_S <= value <= HEARTBEAT_MAX_S:
        raise ConfigError(
            f"HEARTBEAT_INTERVAL must be between {HEARTBEAT_MIN_S} and {HEARTBEAT_MAX_S} seconds, got {value}"
        )
    return value


def _monitors(raw: str) -> "tuple[Monitor, ...]":
    from monitors import parse_monitors  # monitors imports ConfigError from here

    return parse_monitors(raw)


def load_settings(env: Mapping[str, str]) -> Settings:
    settings = Settings(
        env=env.get("BRIDGE_ENV", "production") or "production",
        inbound_secret=env.get("BRIDGE_INBOUND_SECRET", ""),
        ingest_url=env.get("INTERNAL_INGEST_URL", ""),
        ingest_secret=env.get("INGESTION_SECRET_KEY", ""),
        cors_origins=tuple(
            o.strip() for o in env.get("BRIDGE_CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",") if o.strip()
        ),
        heartbeat_interval=_heartbeat(env.get("HEARTBEAT_INTERVAL")),
        monitors=_monitors(env.get("MONITORS", "[]") or "[]"),
        redis_password=env.get("REDIS_PASSWORD") or None,
        clickhouse_user=env.get("CLICKHOUSE_USER", "dashboard_viewer") or "dashboard_viewer",
        clickhouse_password=env.get("CLICKHOUSE_PASSWORD", ""),
        clickhouse_secure=env.get("CLICKHOUSE_SECURE", "true").lower() == "true",
    )
    if not settings.is_development:
        required = {
            "BRIDGE_INBOUND_SECRET": settings.inbound_secret,
            "INTERNAL_INGEST_URL": settings.ingest_url,
            "INGESTION_SECRET_KEY": settings.ingest_secret,
        }
        missing = [name for name, value in required.items() if not value]
        if not settings.monitors:
            missing.append("MONITORS (a non-empty list)")
        if missing:
            raise ConfigError(
                "intel-bridge refuses to start: set " + ", ".join(missing)
                + " (or BRIDGE_ENV=development for local work)"
            )
    return settings
