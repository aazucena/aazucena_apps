"""Error codes and abuse limits on the reaction routes (store half; API half further down)."""
import asyncio
import time

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

db_test = pytest.mark.db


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


async def _fill_changes(db, n, interval="1 second", visitor_prefix="bulk"):
    async with db.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO visitor_reaction_changes (visitor_id, trajectory_id, at) "
                "SELECT :p || g, 'spread' || g, now() - CAST(:i AS interval) "
                "FROM generate_series(1, :n) g"
            ),
            {"p": visitor_prefix, "n": n, "i": interval},
        )


@db_test
async def test_overloaded_counts_all_visitors(store, db):
    await _fill_changes(db, 600)
    out = await store.change("t1", "fresh", "🔥", "add")
    assert (out.changed, out.error) == (True, None)  # the 601st row is allowed to exist
    out = await store.change("t1", "fresh", "🎉", "add")
    assert (out.changed, out.error) == (False, "overloaded")
    assert (await store.confirm("t1", "other", "m", "positive")).error == "overloaded"
    assert await store.current("t1", "fresh") == ("🔥",)


@db_test
async def test_answer_cap_is_429_with_retry_after(store, db):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO visitor_reaction_changes (visitor_id, trajectory_id, at) "
            "SELECT 'rot' || g, 't1', now() - interval '20 seconds' FROM generate_series(1, 31) g"
        ))
    out = await store.change("t1", "fresh", "🔥", "add")
    assert (out.changed, out.error) == (False, "limit")
    assert 38 <= out.retry_after <= 42
    confirm = await store.confirm("t1", "fresh", "m", "positive")
    assert (confirm.error, 38 <= confirm.retry_after <= 42) == ("limit", True)
    assert await store.current("t1", "fresh") == ()
    # another answer is unaffected
    assert (await store.change("t2", "fresh", "🔥", "add")).changed


@db_test
async def test_thirty_changes_on_one_answer_are_allowed(store, db):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO visitor_reaction_changes (visitor_id, trajectory_id) "
            "SELECT 'rot' || g, 't1' FROM generate_series(1, 30) g"
        ))
    assert (await store.change("t1", "fresh", "🔥", "add")).changed


@db_test
async def test_old_changes_do_not_count_toward_the_ceiling(store, db):
    await _fill_changes(db, 700, interval="90 seconds")
    out = await store.change("t1", "fresh", "🔥", "add")
    assert out.error is None and out.changed


@db_test
async def test_no_op_is_never_overloaded(store, db):
    await store.change("t1", "v1", "🔥", "add")
    await _fill_changes(db, 700)
    out = await store.change("t1", "v1", "🔥", "add")
    assert (out.changed, out.error) == (False, None)


@db_test
async def test_limit_reports_retry_after(store, db):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO visitor_reaction_changes (visitor_id, at) "
            "SELECT 'v1', now() - interval '59 minutes' + (g || ' seconds')::interval "
            "FROM generate_series(0, 59) g"
        ))
    out = await store.change("t1", "v1", "🔥", "add")
    assert out.error == "limit"
    assert 55 <= out.retry_after <= 70


@db_test
async def test_store_busy_on_lock_timeout(store, db):
    from app.services.reaction_store import StoreBusy

    async with db.connect() as holder:
        await holder.execute(text("SELECT pg_advisory_xact_lock(hashtextextended('v1', 0))"))
        started = time.monotonic()
        with pytest.raises(StoreBusy):
            await store.change("t1", "v1", "🔥", "add")
        assert 1.5 <= time.monotonic() - started <= 4
        with pytest.raises(StoreBusy):
            await store.confirm("t1", "v1", "m", "positive")
        await holder.rollback()
    assert (await store.change("t1", "v1", "🔥", "add")).changed


async def test_store_unavailable_when_db_down(monkeypatch):
    from app.services import reaction_store

    class Broken:
        def begin(self):
            raise OperationalError("select 1", {}, Exception("connection refused"))

        connect = begin

    monkeypatch.setattr(reaction_store, "engine", Broken())
    with pytest.raises(reaction_store.StoreUnavailable):
        await reaction_store.ReactionStore().change("t1", "v1", "🔥", "add")
    with pytest.raises(reaction_store.StoreUnavailable):
        await reaction_store.ReactionStore().tones("t1", "v1")
