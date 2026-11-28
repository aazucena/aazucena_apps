import os
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from config import ConfigError, load_settings
from conftest import BRIDGE_DIR
from main import create_app

PROD = {"INTERNAL_INGEST_URL": "http://ingest", "INGESTION_SECRET_KEY": "k", "MONITORS": "[]"}
PULSE = {"service": "cms", "status": "UP"}


def test_production_requires_inbound_secret():
    with pytest.raises(ConfigError, match="BRIDGE_INBOUND_SECRET"):
        load_settings(PROD)


def test_production_requires_ingest_url_and_key():
    with pytest.raises(ConfigError) as err:
        load_settings({"BRIDGE_INBOUND_SECRET": "s"})
    assert "INTERNAL_INGEST_URL" in str(err.value)
    assert "INGESTION_SECRET_KEY" in str(err.value)


def test_development_allows_no_secret():
    assert load_settings({"BRIDGE_ENV": "development"}).inbound_secret == ""


def test_heartbeat_defaults_to_300():
    assert load_settings({"BRIDGE_ENV": "development"}).heartbeat_interval == 300


@pytest.mark.parametrize("value", ["59", "901", "abc"])
def test_heartbeat_out_of_range_is_refused(value):
    with pytest.raises(ConfigError, match="HEARTBEAT_INTERVAL"):
        load_settings({"BRIDGE_ENV": "development", "HEARTBEAT_INTERVAL": value})


@pytest.fixture
def client_with_secret(make_settings):
    return TestClient(create_app(make_settings(inbound_secret="s3cret"), run_heartbeat=False))


def test_pulse_without_secret_is_401(client_with_secret):
    assert client_with_secret.post("/pulse/health", json=PULSE).status_code == 401


def test_pulse_with_wrong_length_secret_is_401(client_with_secret):
    r = client_with_secret.post("/pulse/health", json=PULSE, headers={"X-Bridge-Secret": "s3cret-but-longer"})
    assert r.status_code == 401


def test_pulse_with_secret_is_accepted(client_with_secret):
    r = client_with_secret.post("/pulse/health", json=PULSE, headers={"X-Bridge-Secret": "s3cret"})
    assert r.status_code == 200
    assert r.json()["status"] == "queued"


def test_import_refuses_in_production_without_secret():
    r = subprocess.run(
        [sys.executable, "-c", "import main"],
        cwd=BRIDGE_DIR,
        env={"PATH": os.environ["PATH"], "BRIDGE_ENV": "production"},
        capture_output=True,
        text=True,
    )
    assert r.returncode != 0
    assert "BRIDGE_INBOUND_SECRET" in r.stderr
