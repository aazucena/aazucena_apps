import os
from pathlib import Path

# Importing main builds the app, its database engines and IntelBrain at module
# level. Creating them does not connect; these placeholders keep any accidental
# connection pointed at a closed port, and no test reaches the network.
os.environ.setdefault("DATABASE_URL", "postgresql://test:test@127.0.0.1:1/test")
os.environ.setdefault("ANTHROPIC_API_KEY", "test-key")
os.environ.setdefault("VOYAGE_API_KEY", "test-key")
os.environ.setdefault("ENGINE_ENV", "development")

ENGINE_DIR = Path(__file__).resolve().parents[1]
