import pytest
import sqlalchemy as sa
from sqlalchemy import text

pytestmark = pytest.mark.db


async def test_chronicler_quotes_published_rows_only(db, monkeypatch):
    from app.services import chronicler as chronicler_module

    metadata = sa.MetaData()
    awards = sa.Table(
        "chron_awards", metadata,
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("title", sa.String), sa.Column("organization", sa.String),
        sa.Column("year", sa.Integer), sa.Column("published_at", sa.DateTime(timezone=True)),
    )
    no_flag = sa.Table(
        "chron_educations", metadata,
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("degree", sa.String), sa.Column("field", sa.String), sa.Column("institution", sa.String),
    )
    async with db.begin() as conn:
        await conn.run_sync(metadata.create_all)
        await conn.execute(text(
            "INSERT INTO chron_awards (title, organization, year, published_at) VALUES "
            "('Public Award', 'Org', 2024, now()), ('Draft Award', 'Org', 2025, NULL)"
        ))
        await conn.execute(text(
            "INSERT INTO chron_educations (degree, field, institution) VALUES ('Secret Degree', 'F', 'I')"
        ))
    tables = {"awards": awards, "educations": no_flag}
    monkeypatch.setattr(chronicler_module, "get_table", tables.get)
    try:
        shades = await chronicler_module.chronicler.discover_knowledge("awards")
    finally:
        async with db.begin() as conn:
            await conn.run_sync(metadata.drop_all)
    assert "Public Award" in shades
    assert "Draft Award" not in shades
    assert "Secret Degree" not in shades
