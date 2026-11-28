import pytest
from sqlalchemy import text

from tests.conftest import ENGINE_DIR


def test_every_requirement_is_pinned_exactly():
    for name in ("requirements.txt", "requirements-dev.txt"):
        for line in (ENGINE_DIR / name).read_text().splitlines():
            line = line.split("#")[0].strip()
            if line:
                assert "==" in line and ">=" not in line, f"{name}: {line}"


def test_dropped_packages_are_gone():
    names = {
        line.split("==")[0].split("[")[0].strip().lower()
        for line in (ENGINE_DIR / "requirements.txt").read_text().splitlines()
        if "==" in line.split("#")[0]
    }
    for dropped in ("unstructured", "langchain-voyageai", "markdown"):
        assert dropped not in names


def test_image_uses_python_3_13():
    assert "FROM python:3.13-slim" in (ENGINE_DIR / "Dockerfile").read_text()


def test_live_smoke_is_not_collected():
    assert not list((ENGINE_DIR / "tests").glob("test_integrations*"))
    assert (ENGINE_DIR / "scripts" / "live_smoke.py").exists()


@pytest.mark.db
async def test_db_fixture_creates_an_empty_knowledge_table(db):
    async with db.begin() as conn:
        count = (await conn.execute(text("SELECT count(*) FROM knowledge_items"))).scalar()
    assert count == 0
