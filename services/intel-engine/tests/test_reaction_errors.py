"""Error codes and abuse limits on the reaction routes (store half; API half further down)."""
import time

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.core import reactions as rules
from app.services.reaction_store import ChangeOutcome, ConfirmOutcome, StoreBusy, StoreUnavailable
from test_reaction_api import SECRET, TRAJ, FakeStore, _change, _confirm, env  # noqa: F401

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


# --- API half: one body, stable codes -------------------------------------------------

PATHS = (("/brain/reaction", _change), ("/brain/reaction/confirm", _confirm))


class ForcedStore(FakeStore):
    """FakeStore whose change/confirm return a chosen outcome or raise a chosen error."""

    def __init__(self, change=None, confirm=None, **kw):
        super().__init__(**kw)
        self._force = {"change": change, "confirm": confirm}

    async def change(self, *a):
        forced = self._force["change"]
        if isinstance(forced, Exception):
            raise forced
        return forced or await super().change(*a)

    async def confirm(self, *a):
        forced = self._force["confirm"]
        if isinstance(forced, Exception):
            raise forced
        return forced or await super().confirm(*a)


def _assert_error(r, status, code, retry_after=None):
    assert r.status_code == status, r.text
    body = r.json()
    assert set(body) == {"error", "detail"}
    assert body["error"] == code
    assert isinstance(body["detail"], str) and body["detail"]
    assert r.headers.get("Retry-After") == retry_after


def test_bad_key_is_401(env):
    store = FakeStore()
    client, _ = env(store)
    for path, make in PATHS:
        _assert_error(client.post(path, json=make(), headers={"X-API-Key": "wrong"}), 401, "bad_key")
        _assert_error(client.post(path, json=make(), headers={"X-API-Key": ""}), 401, "bad_key")
    assert store.untouched()


def test_other_routes_keep_their_401_body(env):
    client, _ = env(FakeStore())
    r = client.post("/knowledge/search", json={"query": "x"}, headers={"X-API-Key": "wrong"})
    assert r.status_code == 401
    assert r.json() == {"detail": "Invalid or missing API key"}


def test_bad_token_is_403(env):
    store = FakeStore()
    client, _ = env(store)
    for path, make in PATHS:
        for token in ("", "f" * 64, rules.sign("traj_other"), "1.xyz", "x" * 75):
            _assert_error(client.post(path, json=make(reaction_token=token)), 403, "bad_token")
    assert store.untouched()


def test_expired_token_is_410_and_future_token_is_403(env):
    store = FakeStore()
    client, _ = env(store)
    now = time.time()
    old = rules.sign(TRAJ, now=now - rules.REACTION_WINDOW_S - 5)
    edge = rules.sign(TRAJ, now=now - rules.REACTION_WINDOW_S + 30)
    future = rules.sign(TRAJ, now=now + 120)
    for path, make in PATHS:
        _assert_error(client.post(path, json=make(reaction_token=old)), 410, "answer_closed")
        _assert_error(client.post(path, json=make(reaction_token=future)), 403, "bad_token")
        assert client.post(path, json=make(reaction_token=edge)).status_code == 200
    assert len(store.applied) == 1 and len(store.confirmed) == 1


def test_too_large_by_header_and_by_bytes(env):
    store = FakeStore()
    client, _ = env(store)
    for path, make in PATHS:
        r = client.post(path, json=make(emoji="🔥", visitor_id="v" * 5000) if make is _change else make(meaning="m" * 5000))
        _assert_error(r, 413, "too_large")
        # no honest Content-Length: the bytes actually read are capped
        def chunks():
            for _ in range(10):
                yield b" " * 500
        r = client.post(path, content=chunks(), headers={"Content-Type": "application/json"})
        _assert_error(r, 413, "too_large")
    assert store.untouched()


def test_not_json_is_415(env):
    store = FakeStore()
    client, _ = env(store)
    for path, make in PATHS:
        r = client.post(path, content=b'{"a":1}', headers={"Content-Type": "text/plain"})
        _assert_error(r, 415, "not_json")
        r = client.post(path, content=b"x", headers={"Content-Type": ""})
        _assert_error(r, 415, "not_json")
        ok = client.post(path, content=_dump(make()), headers={"Content-Type": "application/json; charset=utf-8"})
        assert ok.status_code == 200
    assert len(store.applied) == 1


def _dump(body):
    import json

    return json.dumps(body).encode()


def test_bad_input_is_422_for_schema_emoji_and_broken_json(env):
    store = FakeStore()
    client, _ = env(store)
    h = {"Content-Type": "application/json"}
    for path, make in PATHS:
        _assert_error(client.post(path, content=b"{not json", headers=h), 422, "bad_input")
        _assert_error(client.post(path, content=b"[]", headers=h), 422, "bad_input")
        _assert_error(client.post(path, content=b"", headers=h), 422, "bad_input")
        _assert_error(client.post(path, json=make(visitor_id="a b")), 422, "bad_input")
    _assert_error(client.post("/brain/reaction", json=_change(emoji="abc")), 422, "bad_input")
    assert store.untouched()


def test_error_bodies_never_echo_input(env):
    store = FakeStore()
    client, _ = env(store)
    r = client.post("/brain/reaction/confirm", json=_confirm(meaning="<script>alert(1)</script>\nx"))
    _assert_error(r, 422, "bad_input")
    assert "<script>" not in r.text and "alert" not in r.text
    r = client.post("/brain/reaction", json=_change(visitor_id="secret visitor"))
    assert "secret" not in r.text


def test_cap_is_409(env):
    store = FakeStore(current=("🔥", "🎉", "💡", "🚀", "❤️"))
    client, _ = env(store)
    _assert_error(client.post("/brain/reaction", json=_change(emoji="🌟")), 409, "cap")
    assert store.untouched()


def test_too_many_changes_is_429_with_retry_after(env):
    store = ForcedStore(
        change=ChangeOutcome((), False, "limit", 123), confirm=ConfirmOutcome(False, "limit", 45)
    )
    client, _ = env(store)
    _assert_error(client.post("/brain/reaction", json=_change()), 429, "too_many_changes", "123")
    _assert_error(client.post("/brain/reaction/confirm", json=_confirm()), 429, "too_many_changes", "45")


def test_overloaded_is_503_with_retry_after_60(env):
    store = ForcedStore(
        change=ChangeOutcome((), False, "overloaded"), confirm=ConfirmOutcome(False, "overloaded")
    )
    client, _ = env(store)
    for path, make in PATHS:
        _assert_error(client.post(path, json=make()), 503, "overloaded", "60")


def test_reactions_off_is_503(env, monkeypatch):
    store = FakeStore()
    client, _ = env(store)
    monkeypatch.delenv("REACTION_SECRET")
    for path, make in PATHS:
        _assert_error(client.post(path, json=make(reaction_token="x")), 503, "reactions_off")
    assert store.untouched()


def test_store_unavailable_is_503_with_retry_after_30(env):
    store = ForcedStore(change=StoreUnavailable(), confirm=StoreUnavailable())
    client, _ = env(store)
    for path, make in PATHS:
        _assert_error(client.post(path, json=make()), 503, "store_unavailable", "30")


def test_store_busy_is_503_with_retry_after_2(env):
    store = ForcedStore(change=StoreBusy(), confirm=StoreBusy())
    client, _ = env(store)
    for path, make in PATHS:
        _assert_error(client.post(path, json=make()), 503, "store_busy", "2")


def test_anything_else_is_500_internal_and_hides_the_text(env, caplog):
    store = ForcedStore(change=RuntimeError("visitor-raw-id exploded"), confirm=RuntimeError("boom"))
    client, _ = env(store)
    r = client.post("/brain/reaction", json=_change())
    _assert_error(r, 500, "internal")
    assert "exploded" not in r.text and "visitor-raw-id" not in caplog.text


def test_check_order(env, monkeypatch):
    store = FakeStore()
    client, _ = env(store)
    bad = {"X-API-Key": "wrong"}
    # 415 before 401
    r = client.post("/brain/reaction", content=b"x", headers={**bad, "Content-Type": "text/plain"})
    _assert_error(r, 415, "not_json")
    # 401 before 422
    _assert_error(client.post("/brain/reaction", content=b"{", headers={**bad, "Content-Type": "application/json"}), 401, "bad_key")
    # reactions_off before 422 and 403
    monkeypatch.delenv("REACTION_SECRET")
    _assert_error(client.post("/brain/reaction", json={"emoji": 1}), 503, "reactions_off")
    monkeypatch.setenv("REACTION_SECRET", SECRET)
    # 422 before 403; empty token is well formed, so 403
    _assert_error(client.post("/brain/reaction", json=_change(emoji="abc", reaction_token="")), 422, "bad_input")
    _assert_error(client.post("/brain/reaction", json=_change(reaction_token="")), 403, "bad_token")
    # 410 before the store is asked (so before 503/429/409)
    old = rules.sign(TRAJ, now=time.time() - rules.REACTION_WINDOW_S - 5)
    _assert_error(client.post("/brain/reaction", json=_change(reaction_token=old)), 410, "answer_closed")
    assert store.untouched()
