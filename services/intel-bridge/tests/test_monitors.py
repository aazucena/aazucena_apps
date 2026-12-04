import json
from pathlib import Path

import pytest

from config import ConfigError, load_settings
from conftest import BRIDGE_DIR, REPO
from monitors import SERVICE_IDS, Monitor, parse_monitors

EXAMPLE = (BRIDGE_DIR / "monitors.example.json").read_text()


def one(entry: dict) -> str:
    return json.dumps([entry])


def test_service_ids_are_the_canonical_eight():
    assert SERVICE_IDS == ("cms", "clickhouse", "redis", "intel-bridge", "intel-engine", "portfolio", "analytics", "websocket")


def test_parses_each_check_type():
    monitors = parse_monitors(json.dumps([
        {"id": "cms", "check": "http", "url": "http://cms:1337/_health"},
        {"id": "portfolio", "check": "http_json", "url": "https://aazucena.com/api/health", "timeout_s": 3},
        {"id": "redis", "check": "redis", "host": "redis"},
        {"id": "clickhouse", "check": "clickhouse", "host": "ch", "expect_migration": "V010"},
    ]))
    assert monitors[0] == Monitor(id="cms", check="http", url="http://cms:1337/_health")
    assert monitors[1].timeout_s == 3
    assert monitors[2].port == 6379
    assert monitors[3].port == 8123 and monitors[3].expect_migration == "V010"


def test_refuses_invalid_json():
    with pytest.raises(ConfigError, match="MONITORS"):
        parse_monitors("[{")


def test_refuses_a_non_list():
    with pytest.raises(ConfigError, match="list"):
        parse_monitors('{"id": "cms"}')


def test_refuses_unknown_id():
    with pytest.raises(ConfigError) as err:
        parse_monitors(one({"id": "strapi", "check": "http", "url": "http://x"}))
    assert "strapi" in str(err.value) and "0" in str(err.value)


def test_refuses_intel_bridge():
    with pytest.raises(ConfigError, match="intel-bridge"):
        parse_monitors(one({"id": "intel-bridge", "check": "http", "url": "http://x"}))


def test_refuses_duplicate_id():
    entry = {"id": "cms", "check": "http", "url": "http://x"}
    with pytest.raises(ConfigError, match="cms"):
        parse_monitors(json.dumps([entry, entry]))


def test_refuses_unknown_check_type():
    with pytest.raises(ConfigError, match="tcp"):
        parse_monitors(one({"id": "cms", "check": "tcp", "url": "http://x"}))


def test_refuses_unknown_key():
    with pytest.raises(ConfigError, match="timout_s"):
        parse_monitors(one({"id": "cms", "check": "http", "url": "http://x", "timout_s": 3}))


@pytest.mark.parametrize("entry", [
    {"id": "cms", "check": "http"},
    {"id": "cms", "check": "http_json", "url": "ftp://x"},
    {"id": "redis", "check": "redis"},
])
def test_refuses_missing_or_bad_target(entry):
    with pytest.raises(ConfigError, match=entry["id"]):
        parse_monitors(one(entry))


@pytest.mark.parametrize("t", [0, -1, 31, "5"])
def test_refuses_timeout_out_of_range(t):
    with pytest.raises(ConfigError, match="timeout_s"):
        parse_monitors(one({"id": "cms", "check": "http", "url": "http://x", "timeout_s": t}))


def test_expect_migration_only_on_clickhouse_and_shaped_vnnn():
    with pytest.raises(ConfigError, match="expect_migration"):
        parse_monitors(one({"id": "clickhouse", "check": "clickhouse", "host": "ch", "expect_migration": "10"}))
    with pytest.raises(ConfigError, match="expect_migration"):
        parse_monitors(one({"id": "redis", "check": "redis", "host": "r", "expect_migration": "V010"}))


def test_production_refuses_empty_monitors():
    env = {"BRIDGE_INBOUND_SECRET": "s", "INTERNAL_INGEST_URL": "http://i", "INGESTION_SECRET_KEY": "k", "MONITORS": "[]"}
    with pytest.raises(ConfigError, match="MONITORS"):
        load_settings(env)


def test_production_reports_a_bad_entry():
    env = {"BRIDGE_INBOUND_SECRET": "s", "INTERNAL_INGEST_URL": "http://i", "INGESTION_SECRET_KEY": "k",
           "MONITORS": one({"id": "cmss", "check": "http", "url": "http://x"})}
    with pytest.raises(ConfigError, match="cmss"):
        load_settings(env)


def test_settings_carry_parsed_monitors():
    settings = load_settings({"BRIDGE_ENV": "development", "MONITORS": one({"id": "redis", "check": "redis", "host": "r"})})
    assert settings.monitors == (Monitor(id="redis", check="redis", host="r", port=6379),)


def test_example_file_parses_and_uses_canonical_ids():
    monitors = parse_monitors(EXAMPLE)
    assert {m.id for m in monitors} == {"cms", "clickhouse", "redis", "intel-engine", "portfolio", "analytics", "websocket"}


def test_expect_migration_in_example_is_the_latest_migration_file():
    files = (REPO / "services/clickhouse/migrations").glob("V[0-9][0-9][0-9]__*.sql")
    latest = max(p.name[:4] for p in files)
    clickhouse = next(m for m in parse_monitors(EXAMPLE) if m.id == "clickhouse")
    assert clickhouse.expect_migration == latest


def test_env_example_reaches_the_example_clickhouse_over_plain_http():
    # The example targets ClickHouse's private plain-HTTP port (8123); TLS there
    # would leave ClickHouse DOWN on the status page.
    from dotenv import dotenv_values

    settings = load_settings(dotenv_values(BRIDGE_DIR / ".env.example"))
    clickhouse = next(m for m in settings.monitors if m.id == "clickhouse")
    assert clickhouse.port == 8123
    assert settings.clickhouse_secure is False
