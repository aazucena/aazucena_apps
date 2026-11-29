"""Write the committed API contract, openapi.json, from the app.

Run after changing a route: .venv-tests/bin/python export_openapi.py
Importing main builds its database engines and IntelBrain without connecting;
the placeholders below keep any accidental connection on a closed port.
"""

import json
import os
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql://export:export@127.0.0.1:1/export")
os.environ.setdefault("AI_GATEWAY_API_KEY", "export-placeholder")
os.environ.setdefault("VOYAGE_API_KEY", "export-placeholder")
os.environ.setdefault("ENGINE_ENV", "development")

import main  # noqa: E402

path = Path(__file__).with_name("openapi.json")
spec = main.app.openapi()
path.write_text(json.dumps(spec, indent=2, sort_keys=True) + "\n")
print(f"wrote {path.name}: {len(spec['paths'])} paths")
