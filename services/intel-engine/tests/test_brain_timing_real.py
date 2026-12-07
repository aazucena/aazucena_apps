"""--real in brain_timing.py is owner-only: it must refuse to run without the owner's keys."""

import subprocess
import sys
from pathlib import Path

from scripts.perf.brain_timing import REAL_ENV, missing_real_env

ENGINE_DIR = Path(__file__).resolve().parents[1]


def test_missing_real_env_names_every_unset_or_blank_variable():
    assert missing_real_env({}) == list(REAL_ENV)
    assert missing_real_env({"AI_GATEWAY_API_KEY": "  ", "VOYAGE_API_KEY": "x", "DATABASE_URL": "y"}) == [
        "AI_GATEWAY_API_KEY"
    ]
    assert missing_real_env({name: "set" for name in REAL_ENV}) == []


def test_real_run_refuses_to_start_without_the_keys():
    # An empty environment: no keys, and --real must not fall back to the placeholders.
    result = subprocess.run(
        [sys.executable, "-m", "scripts.perf.brain_timing", "--real", "--runs", "1", "--out", "/dev/null"],
        cwd=ENGINE_DIR,
        env={"PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode != 0
    assert "--real needs AI_GATEWAY_API_KEY, VOYAGE_API_KEY, DATABASE_URL" in result.stderr
    assert "nothing was run" in result.stderr
