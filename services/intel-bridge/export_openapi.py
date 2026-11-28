"""Write the committed API contract, openapi.json, from the app.

Run after changing a route: .venv/bin/python export_openapi.py
"""

import json
import os
from pathlib import Path

# Importing main builds an app from the environment; development needs no secrets.
os.environ.setdefault("BRIDGE_ENV", "development")

from config import load_settings  # noqa: E402
from main import create_app  # noqa: E402

app = create_app(load_settings({"BRIDGE_ENV": "development"}), run_heartbeat=False)
path = Path(__file__).with_name("openapi.json")
path.write_text(json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n")
print(f"wrote {path.name}: {len(app.openapi()['paths'])} paths")
