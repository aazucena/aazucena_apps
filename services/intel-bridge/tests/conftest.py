import os
from pathlib import Path

# Tests import main, which builds its app from the environment at import time.
os.environ.setdefault("BRIDGE_ENV", "development")

import pytest  # noqa: E402

from config import load_settings  # noqa: E402

BRIDGE_DIR = Path(__file__).resolve().parents[1]
REPO = BRIDGE_DIR.parents[1]


@pytest.fixture
def make_settings():
    """Development settings with field overrides."""
    from dataclasses import replace

    def build(**overrides):
        return replace(load_settings({"BRIDGE_ENV": "development"}), **overrides)

    return build
