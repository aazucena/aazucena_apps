"""The MONITORS list: which services the bridge checks, and how.

MONITORS is a JSON array in the environment. Each entry names a canonical
service id (service-ids.json), a check type and its target. It carries no
secrets: Redis and ClickHouse credentials come from their own variables.
"""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, get_args

from config import ConfigError

CheckType = Literal["http", "http_json", "redis", "clickhouse"]
CHECK_TYPES: tuple[str, ...] = get_args(CheckType)

SERVICE_IDS: tuple[str, ...] = tuple(json.loads((Path(__file__).parent / "service-ids.json").read_text()))
SELF_ID = "intel-bridge"
DEFAULT_PORTS = {"redis": 6379, "clickhouse": 8123}
MAX_TIMEOUT_S = 30
ALLOWED_KEYS = {"id", "check", "url", "host", "port", "timeout_s", "expect_migration"}
MIGRATION_RE = re.compile(r"^V[0-9]{3}$")


@dataclass(frozen=True)
class Monitor:
    id: str
    check: CheckType
    url: str | None = None
    host: str | None = None
    port: int | None = None
    timeout_s: float = 5.0
    expect_migration: str | None = None


def _entry(index: int, raw: object) -> Monitor:
    if not isinstance(raw, dict):
        raise ConfigError(f"MONITORS entry {index} must be an object")
    sid = raw.get("id")
    where = f"MONITORS entry {index} ({sid})"
    unknown = sorted(set(raw) - ALLOWED_KEYS)
    if unknown:
        raise ConfigError(f"{where}: unknown key(s) {', '.join(unknown)}")
    if sid == SELF_ID:
        raise ConfigError(f"{where}: intel-bridge reports itself; remove it from MONITORS")
    if sid not in SERVICE_IDS:
        raise ConfigError(f"{where}: id must be one of {', '.join(i for i in SERVICE_IDS if i != SELF_ID)}")
    check = raw.get("check")
    if check not in CHECK_TYPES:
        raise ConfigError(f"{where}: check {check!r} must be one of {', '.join(CHECK_TYPES)}")

    timeout = raw.get("timeout_s", 5.0)
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or not 0 < timeout <= MAX_TIMEOUT_S:
        raise ConfigError(f"{where}: timeout_s must be a number above 0 and at most {MAX_TIMEOUT_S}")

    url = raw.get("url")
    host = raw.get("host")
    port = raw.get("port")
    if check in ("http", "http_json"):
        if not isinstance(url, str) or not url.startswith(("http://", "https://")):
            raise ConfigError(f"{where}: an {check} check needs a url starting with http:// or https://")
    else:
        if not isinstance(host, str) or not host:
            raise ConfigError(f"{where}: a {check} check needs a host")
        if port is None:
            port = DEFAULT_PORTS[check]
        elif isinstance(port, bool) or not isinstance(port, int) or not 0 < port < 65536:
            raise ConfigError(f"{where}: port must be a whole number from 1 to 65535")

    expect = raw.get("expect_migration")
    if expect is not None:
        if check != "clickhouse":
            raise ConfigError(f"{where}: expect_migration applies to clickhouse checks only")
        if not isinstance(expect, str) or not MIGRATION_RE.match(expect):
            raise ConfigError(f"{where}: expect_migration must look like V010")

    return Monitor(id=sid, check=check, url=url, host=host, port=port, timeout_s=timeout, expect_migration=expect)


def parse_monitors(raw: str) -> tuple[Monitor, ...]:
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise ConfigError(f"MONITORS is not valid JSON: {e}") from None
    if not isinstance(data, list):
        raise ConfigError("MONITORS must be a JSON list of monitor objects")
    monitors = tuple(_entry(i, entry) for i, entry in enumerate(data))
    seen: set[str] = set()
    for i, m in enumerate(monitors):
        if m.id in seen:
            raise ConfigError(f"MONITORS entry {i} ({m.id}): duplicate id")
        seen.add(m.id)
    return monitors
