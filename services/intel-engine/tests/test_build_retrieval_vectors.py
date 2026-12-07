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
