import os
from pathlib import Path

import pytest

# Importing main builds the app, its database engines and IntelBrain at module
# level. Creating them does not connect; these placeholders keep any accidental
# connection pointed at a closed port, and no test reaches the network.
os.environ.setdefault("DATABASE_URL", "postgresql://test:test@127.0.0.1:1/test")
os.environ.setdefault("AI_GATEWAY_API_KEY", "test-key")
os.environ.setdefault("VOYAGE_API_KEY", "test-key")
os.environ.setdefault("ENGINE_ENV", "development")

# A real database for @pytest.mark.db tests. app.core.database reads
# DATABASE_URL at import, so this must run before anything imports app.
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
if TEST_DATABASE_URL:
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL

ENGINE_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture
async def db():
    """Initialise the vector store, empty knowledge_items, and yield the engine.

    Skips when TEST_DATABASE_URL is unset, unless REQUIRE_DB_TESTS=1 (CI), which fails.
    """
    if not TEST_DATABASE_URL:
        if os.environ.get("REQUIRE_DB_TESTS") == "1":
            pytest.fail("REQUIRE_DB_TESTS=1 but TEST_DATABASE_URL is not set")
        pytest.skip("TEST_DATABASE_URL is not set")

    from sqlalchemy import text

    from app.core.database import engine
    from app.services.indexer import KnowledgeIndexer

    await KnowledgeIndexer().init_vector_store()
    async with engine.begin() as conn:
        await conn.execute(text("TRUNCATE TABLE knowledge_items RESTART IDENTITY"))
    yield engine
    # Pooled connections belong to this test's event loop.
    await engine.dispose()
