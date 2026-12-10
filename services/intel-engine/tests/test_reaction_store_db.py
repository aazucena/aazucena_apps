import pytest
from sqlalchemy import text

from app.core.reactions import ChangeResult

pytestmark = pytest.mark.db


@pytest.fixture
async def store(db):
    from app.services.reaction_store import ReactionStore, ensure_reaction_tables

    await ensure_reaction_tables()
    async with db.begin() as conn:
        await conn.execute(text(
            "TRUNCATE visitor_reactions, visitor_reaction_changes, visitor_reading_confirmations "
            "RESTART IDENTITY"
        ))
    return ReactionStore()


async def _count(db, table):
    async with db.connect() as conn:
        return (await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one()


async def test_apply_then_current(store):
    await store.apply("t1", "v1", ChangeResult(("🔥", "👍"), True, None))
    assert set(await store.current("t1", "v1")) == {"🔥", "👍"}
    assert await store.current("t1", "other") == ()
    assert await store.current("t2", "v1") == ()


async def test_apply_replaces_the_set(store):
    await store.apply("t1", "v1", ChangeResult(("🔥", "👍"), True, None))
    await store.apply("t1", "v1", ChangeResult(("🔥", "👎"), True, None))
    assert set(await store.current("t1", "v1")) == {"🔥", "👎"}


async def test_repeated_changes_are_idempotent(store, db):
    from app.core.reactions import apply_change

    current: tuple[str, ...] = ()
    for emoji, action in (("🔥", "add"), ("🔥", "add"), ("🔥", "remove"), ("🔥", "add")):
        result = apply_change(current, emoji, action)
        await store.apply("t1", "v1", result)
        current = result.emojis
    assert await store.current("t1", "v1") == ("🔥",)
    assert await _count(db, "visitor_reactions") == 1
    assert await _count(db, "visitor_reaction_changes") == 3


async def test_no_op_inserts_no_change_row(store, db):
    await store.apply("t1", "v1", ChangeResult((), False, None))
    assert await _count(db, "visitor_reaction_changes") == 0


async def test_changes_last_hour_ignores_old_rows(store, db):
    await store.apply("t1", "v1", ChangeResult(("🔥",), True, None))
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO visitor_reaction_changes (visitor_id, at) "
            "VALUES ('v1', now() - interval '2 hours'), ('v2', now())"
        ))
    assert await store.changes_last_hour("v1") == 1
    assert await store.changes_last_hour("v2") == 1
    assert await store.changes_last_hour("nobody") == 0


async def test_confirm_upserts_and_tones_read_back(store, db):
    await store.confirm("t1", "v1", "it fits", "positive")
    await store.confirm("t1", "v1", "not quite", "negative")
    assert await _count(db, "visitor_reading_confirmations") == 1
    assert await store.tones("t1", "v1") == ("negative",)
    assert await store.tones("t1", "v2") == ()
