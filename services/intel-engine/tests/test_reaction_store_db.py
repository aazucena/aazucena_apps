import asyncio

import pytest
from sqlalchemy import text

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


async def test_change_then_current(store):
    out = await store.change("t1", "v1", "🔥", "add")
    assert (out.emojis, out.changed, out.error) == (("🔥",), True, None)
    await store.change("t1", "v1", "👍", "add")
    assert set(await store.current("t1", "v1")) == {"🔥", "👍"}
    assert await store.current("t1", "other") == ()
    assert await store.current("t2", "v1") == ()


async def test_thumb_replaces_thumb(store):
    await store.change("t1", "v1", "👍", "add")
    out = await store.change("t1", "v1", "👎", "add")
    assert out.emojis == ("👎",)
    assert await store.current("t1", "v1") == ("👎",)


async def test_repeated_changes_are_idempotent(store, db):
    for emoji, action in (("🔥", "add"), ("🔥", "add"), ("🔥", "remove"), ("🔥", "add")):
        await store.change("t1", "v1", emoji, action)
    assert await store.current("t1", "v1") == ("🔥",)
    assert await _count(db, "visitor_reactions") == 1
    assert await _count(db, "visitor_reaction_changes") == 3


async def test_changes_last_hour_ignores_old_rows(store, db):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO visitor_reaction_changes (visitor_id, at) "
            "SELECT 'v1', now() - interval '2 hours' FROM generate_series(1, 60)"
        ))
    out = await store.change("t1", "v1", "🔥", "add")
    assert out.changed and out.error is None


async def test_limit_stops_the_sixty_first_change(store, db):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO visitor_reaction_changes (visitor_id) SELECT 'v1' FROM generate_series(1, 60)"
        ))
    out = await store.change("t1", "v1", "🔥", "add")
    assert (out.changed, out.error) == (False, "limit")
    assert await store.current("t1", "v1") == ()
    assert (await store.confirm("t1", "v1", "m", "positive")).error == "limit"


async def test_concurrent_adds_keep_both(store):
    await asyncio.gather(store.change("t1", "v1", "🔥", "add"), store.change("t1", "v1", "🎉", "add"))
    assert set(await store.current("t1", "v1")) == {"🔥", "🎉"}


async def test_concurrent_adds_respect_the_cap(store):
    emojis = ["🔥", "🎉", "💡", "🚀", "🌟", "🎯", "🧠", "🍀"]
    outs = await asyncio.gather(*(store.change("t1", "v1", e, "add") for e in emojis))
    assert len(await store.current("t1", "v1")) == 5
    assert sorted(o.error or "ok" for o in outs) == ["cap"] * 3 + ["ok"] * 5


async def test_concurrent_thumbs_leave_one(store):
    await asyncio.gather(store.change("t1", "v1", "👍", "add"), store.change("t1", "v1", "👎", "add"))
    thumbs = [e for e in await store.current("t1", "v1") if e in ("👍", "👎")]
    assert len(thumbs) == 1


async def test_repeat_confirm_adds_no_change_row(store, db):
    first = await store.confirm("t1", "v1", "it fits", "positive")
    again = await store.confirm("t1", "v1", "it fits", "positive")
    assert (first.changed, again.changed) == (True, False)
    assert await _count(db, "visitor_reaction_changes") == 1
    third = await store.confirm("t1", "v1", "it fits", "negative")
    assert third.changed and await _count(db, "visitor_reaction_changes") == 2


async def test_confirm_upserts_and_tones_read_back(store, db):
    await store.confirm("t1", "v1", "it fits", "positive")
    await store.confirm("t1", "v1", "not quite", "negative")
    assert await _count(db, "visitor_reading_confirmations") == 1
    assert await store.tones("t1", "v1") == ("negative",)
    assert await store.tones("t1", "v2") == ()
