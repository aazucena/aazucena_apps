"""The reaction and confirm routes, through the real api_router with the store faked."""

import re
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import deps, reactions
from app.api.router import api_router
from app.core import reactions as rules
from app.services.reaction_store import ChangeOutcome, ConfirmOutcome

KEY = "test-engine-key"
SECRET = "unit-test-secret"
TRAJ = "traj_abc123"


class FakeStore:
    """Same contract as ReactionStore, in memory; `changes` is the visitor's hourly count."""

    def __init__(self, current=(), changes=0, tones=()):
        self._current = tuple(current)
        self._changes = changes
        self._tones = tuple(tones)
        self._confirmation = None
        self.applied = []
        self.confirmed = []

    async def change(self, trajectory_id, visitor_id, emoji, action):
        result = rules.apply_change(self._current, emoji, action)
        if result.error is None and not result.changed:
            return ChangeOutcome(result.emojis, False, None)
        if self._changes >= rules.MAX_CHANGES_PER_HOUR:  # the hourly limit comes before the cap
            return ChangeOutcome(self._current, False, "limit", 60)
        if result.error is not None:
            return ChangeOutcome(result.emojis, False, result.error)
        self.applied.append((trajectory_id, visitor_id, result))
        self._current = result.emojis
        return ChangeOutcome(result.emojis, True, None)

    async def current(self, trajectory_id, visitor_id):
        return self._current

    async def confirm(self, trajectory_id, visitor_id, meaning, tone):
        if self._confirmation == (meaning, tone):
            return ConfirmOutcome(False, None)
        if self._changes >= rules.MAX_CHANGES_PER_HOUR:
            return ConfirmOutcome(False, "limit")
        self._confirmation = (meaning, tone)
        self.confirmed.append((trajectory_id, visitor_id, meaning, tone))
        self._tones = (tone,)
        return ConfirmOutcome(True, None)

    async def tones(self, trajectory_id, visitor_id):
        return self._tones

    def untouched(self):
        return not self.applied and not self.confirmed


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("REACTION_SECRET", SECRET)
    monkeypatch.setattr(deps, "_CONFIGURED_KEY", KEY)
    agent = MagicMock()
    monkeypatch.setattr(reactions, "rl_agent", agent)

    def build(store):
        monkeypatch.setattr(reactions, "store", store)
        app = FastAPI()
        app.include_router(api_router)
        return TestClient(app, headers={"X-API-Key": KEY}), agent

    return build


def _change(**over):
    body = {
        "trajectory_id": TRAJ,
        "reaction_token": rules.sign(TRAJ),
        "visitor_id": "visitor-raw-id",
        "emoji": "🔥",
        "action": "add",
    }
    body.update(over)
    return body


def _confirm(**over):
    body = {
        "trajectory_id": TRAJ,
        "reaction_token": rules.sign(TRAJ),
        "visitor_id": "visitor-raw-id",
        "meaning": "It answered my question",
        "tone": "positive",
    }
    body.update(over)
    return body


def test_bad_token_records_nothing(env):
    store = FakeStore()
    client, agent = env(store)
    for token in ("f" * 64, rules.sign("traj_other"), ""):
        r = client.post("/brain/reaction", json=_change(reaction_token=token))
        assert (r.status_code, r.json()["error"]) == (403, "BAD_TOKEN")
        r = client.post("/brain/reaction/confirm", json=_confirm(reaction_token=token))
        assert (r.status_code, r.json()["error"]) == (403, "BAD_TOKEN")
    assert store.untouched()
    agent._send_visitor_reaction.assert_not_called()
    agent._send_step.assert_not_called()


def test_change_adds_and_returns_the_set(env):
    store = FakeStore()
    client, _ = env(store)
    r = client.post("/brain/reaction", json=_change())
    assert r.status_code == 200
    assert r.json() == {"emojis": ["🔥"], "visitor_score": None}
    assert len(store.applied) == 1


def test_bad_emoji_is_422(env):
    store = FakeStore()
    client, _ = env(store)
    r = client.post("/brain/reaction", json=_change(emoji="abc"))
    assert (r.status_code, r.json()["error"]) == (422, "BAD_INPUT")
    assert store.untouched()


def test_hourly_limit_wins_over_the_cap(env):
    store = FakeStore(current=("🔥", "🎉", "💡", "🚀", "❤️"), changes=60)
    client, _ = env(store)
    r = client.post("/brain/reaction", json=_change(emoji="🌟"))
    assert (r.status_code, r.json()["error"]) == (429, "TOO_MANY_CHANGES")


def test_sixth_reaction_is_409(env):
    store = FakeStore(current=("🔥", "🎉", "💡", "🚀", "❤️"))
    client, agent = env(store)
    r = client.post("/brain/reaction", json=_change(emoji="🌟"))
    assert (r.status_code, r.json()["error"]) == (409, "CAP")
    assert store.untouched()
    agent._send_visitor_reaction.assert_not_called()


def test_rate_limit_is_429(env):
    store = FakeStore(changes=60)
    client, _ = env(store)
    r = client.post("/brain/reaction", json=_change())
    assert (r.status_code, r.json()["error"]) == (429, "TOO_MANY_CHANGES")
    assert store.untouched()


def test_rate_limit_does_not_block_a_no_op(env):
    store = FakeStore(current=("🔥",), changes=60)
    client, agent = env(store)
    r = client.post("/brain/reaction", json=_change())
    assert r.status_code == 200
    assert r.json()["emojis"] == ["🔥"]
    assert store.untouched()
    agent._send_visitor_reaction.assert_not_called()


def test_change_sends_one_log_row_with_hashed_visitor(env):
    store = FakeStore()
    client, agent = env(store)
    client.post("/brain/reaction", json=_change())
    agent._send_visitor_reaction.assert_called_once()
    call = agent._send_visitor_reaction.call_args
    assert rules.hash_visitor("visitor-raw-id") in call.args or rules.hash_visitor("visitor-raw-id") in call.kwargs.values()
    assert "visitor-raw-id" not in repr(call)


def test_confirm_records_step_and_score(env):
    store = FakeStore(current=("👍",))
    client, agent = env(store)
    r = client.post("/brain/reaction/confirm", json=_confirm())
    assert r.status_code == 200
    assert r.json() == {"emojis": ["👍"], "visitor_score": 1.0}
    assert store.confirmed == [(TRAJ, "visitor-raw-id", "It answered my question", "positive")]
    agent._send_visitor_reaction.assert_called_once()
    agent._send_step.assert_called_once()
    args = agent._send_step.call_args.args
    assert args[0] == TRAJ and args[1] == 100
    assert args[3] == "VISITOR_REACTION_CONFIRMED" and args[4] == 0.0
    # The session id must pass the analytics ingest's z.string().uuid() (Zod 4's pattern).
    zod_uuid = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")
    assert zod_uuid.match(args[5]), args[5]
    assert args[5] != rules.hash_visitor("visitor-raw-id")
    assert "visitor-raw-id" not in repr(agent.mock_calls)


def test_confirm_step_payload_passes_the_ingest_shape(monkeypatch):
    """The exact body _send_step posts for a confirm, against the ingest's ai_trajectory rules."""
    from app.api.reactions import CONFIRM_STEP_INDEX, confirm_session_id
    from app.core.rl_agent import rl_agent as real_agent

    sent = []
    monkeypatch.setattr(real_agent, "_schedule", lambda payload, *a: sent.append(payload))
    session = confirm_session_id(rules.hash_visitor("visitor-raw-id"))
    real_agent._send_step(TRAJ, CONFIRM_STEP_INDEX, {"tone": "positive"}, "VISITOR_REACTION_CONFIRMED", 0.0, session)
    (payload,) = sent
    assert payload["type"] == "ai_trajectory" and payload["reward"] == 0.0
    assert re.match(r"^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", payload["sessionId"])
    assert confirm_session_id(rules.hash_visitor("visitor-raw-id")) == session


def test_confirm_rejects_multiline_meaning(env):
    store = FakeStore()
    client, _ = env(store)
    r = client.post("/brain/reaction/confirm", json=_confirm(meaning="a\nb"))
    assert r.status_code == 422
    assert store.untouched()


def test_reactions_off_without_secret(env, monkeypatch):
    store = FakeStore()
    client, _ = env(store)
    monkeypatch.delenv("REACTION_SECRET")
    for path, body in (("/brain/reaction", _change(reaction_token="x")), ("/brain/reaction/confirm", _confirm(reaction_token="x"))):
        r = client.post(path, json=body)
        assert (r.status_code, r.json()["error"]) == (503, "REACTIONS_OFF")
    assert store.untouched()


def test_routes_need_the_api_key(env):
    store = FakeStore()
    client, _ = env(store)
    for path, body in (("/brain/reaction", _change()), ("/brain/reaction/confirm", _confirm())):
        r = client.post(path, json=body, headers={"X-API-Key": "wrong"})
        assert r.status_code == 401
    assert store.untouched()


def test_confirm_rate_limit_is_429(env):
    store = FakeStore(changes=60)
    client, agent = env(store)
    r = client.post("/brain/reaction/confirm", json=_confirm())
    assert (r.status_code, r.json()["error"]) == (429, "TOO_MANY_CHANGES")
    assert store.untouched()
    agent._send_visitor_reaction.assert_not_called()
    agent._send_step.assert_not_called()


def test_repeat_confirm_sends_nothing(env):
    store = FakeStore()
    client, agent = env(store)
    assert client.post("/brain/reaction/confirm", json=_confirm()).status_code == 200
    agent.reset_mock()
    r = client.post("/brain/reaction/confirm", json=_confirm())
    assert r.status_code == 200
    assert len(store.confirmed) == 1
    agent._send_visitor_reaction.assert_not_called()
    agent._send_step.assert_not_called()


def test_meaning_rejects_line_separators_and_controls(env):
    store = FakeStore()
    client, _ = env(store)
    for bad in ("a\u2028b", "a\u2029b", "a\u0085b", "a\x0bb", "a\x00b", "   "):
        r = client.post("/brain/reaction/confirm", json=_confirm(meaning=bad))
        assert r.status_code == 422, repr(bad)
    assert store.untouched()


def test_visitor_id_shape(env):
    store = FakeStore()
    client, _ = env(store)
    for bad in ("", "a b", "a\x00"):
        assert client.post("/brain/reaction", json=_change(visitor_id=bad)).status_code == 422, repr(bad)
        assert client.post("/brain/reaction/confirm", json=_confirm(visitor_id=bad)).status_code == 422, repr(bad)
    assert store.untouched()


def test_reactions_off_before_bad_token(env, monkeypatch):
    store = FakeStore()
    client, _ = env(store)
    monkeypatch.delenv("REACTION_SECRET")
    r = client.post("/brain/reaction", json=_change(reaction_token="f" * 64))
    assert (r.status_code, r.json()["error"]) == (503, "REACTIONS_OFF")
