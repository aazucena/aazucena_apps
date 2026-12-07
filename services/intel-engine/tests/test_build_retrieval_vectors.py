"""The owner-run vector builder refuses before any call; these tests never reach the network."""
import os
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "build_retrieval_vectors.py"


def _run(*args, env=None):
    base = {k: v for k, v in os.environ.items() if k != "VOYAGE_API_KEY"}
    return subprocess.run(
        [sys.executable, str(SCRIPT), *args], env={**base, **(env or {})}, capture_output=True, text=True, timeout=60
    )


def test_builder_refuses_without_confirmation():
    result = _run(env={"VOYAGE_API_KEY": "placeholder"})
    assert result.returncode == 2
    assert "--confirm-live" in result.stderr


def test_builder_refuses_without_voyage_key():
    result = _run("--confirm-live")
    assert result.returncode == 2
    assert "VOYAGE_API_KEY" in result.stderr


def test_builder_refuses_a_remote_database():
    result = _run(
        "--confirm-live",
        env={"VOYAGE_API_KEY": "placeholder", "TEST_DATABASE_URL": "postgresql://u@db.example.test:5432/railway"},
    )
    assert result.returncode == 2
    assert "localhost" in result.stderr


def test_builder_refuses_the_app_database():
    url = "postgresql://postgres@127.0.0.1:5432/postgres"
    result = _run(
        "--confirm-live",
        env={"VOYAGE_API_KEY": "placeholder", "TEST_DATABASE_URL": url, "DATABASE_URL": url},
    )
    assert result.returncode == 2
    assert "DATABASE_URL" in result.stderr
