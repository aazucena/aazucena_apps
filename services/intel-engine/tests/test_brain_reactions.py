import json

import pytest

from app.core.keeper import EDGE_LINE
from app.core.reaction_reading import streak_line
from scripts.perf.fakes import INTENT_TEXT, PINNED_ANSWER, install_fakes
from tests.test_brain_relevance import doc
from tests.test_brain_streaming import QUERY, stream_brain  # noqa: F401

EARLIER = "brain_earlier1"
READING = "You reacted 🤔 to my last answer. Was it unclear?"
MEANINGS = [
    {"text": "It was unclear", "tone": "negative"},
    {"text": "It made me think", "tone": "positive"},
]


@pytest.fixture
def secret(monkeypatch):
    monkeypatch.setenv("REACTION_SECRET", "test-reaction-secret")


def reaction(emojis=("🤔",), token=None):
    from app.core.reactions import sign

    return {
        "trajectory_id": EARLIER,
        "reaction_token": token if token is not None else sign(EARLIER),
        "emojis": list(emojis),
        "answer_excerpt": "An earlier answer about the monorepo.",
    }


def intent_json(**extra):
    data = {"reasoning": "r", "intent": "GENERAL_INFO", "stated_purpose": None, "candidate_purposes": []}
    data.update(extra)
    return json.dumps(data, ensure_ascii=False)


READING_INTENT = intent_json(reaction_reading=READING, reaction_meanings=MEANINGS)


async def collect(brain, query=QUERY, **kwargs):
    return [e async for e in brain.process_query(query, **kwargs)]


def names(events):
    return [e["event"] for e in events]


def of(events, name):
    return [json.loads(e["data"]) for e in events if e["event"] == name]


def answer_text(events):
    return "".join(of(events, "token"))


def prompts(brain, kind):
    return ["\n".join(str(m.content) for m in messages) for k, messages in brain._llm.seen if k == kind]


def step_names(steps):
    return [a[3] for a, _ in steps]


async def test_reading_comes_before_the_first_token(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT
    attached = reaction()
    events = await collect(brain, reaction=attached)
    readings = of(events, "reaction_reading")
    assert readings == [
        {
            "trajectory_id": EARLIER,
            "reaction_token": attached["reaction_token"],
            "mode": "reading",
            "reading": READING,
            "meanings": MEANINGS,
        }
    ]
    assert names(events).index("reaction_reading") < names(events).index("token")
    # The intent step saw the reactions as data; the answer model was told the reading is shown.
    assert "🤔" in prompts(brain, "intent")[0] and "An earlier answer" in prompts(brain, "intent")[0]
    assert "Do not repeat it" in prompts(brain, "answer")[0]
    read = [(a, k) for a, k in steps if a[3] == "READ_REACTION"]
    assert len(read) == 1
    observation = json.loads(read[0][1]["observation"])
    assert observation["read_trajectory_id"] == EARLIER
    assert observation["emojis"] == ["🤔"] and observation["mode"] == "reading"
    assert observation["reading"] == READING and observation["meanings"] == MEANINGS
    assert read[0][0][4] == 0.0
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_no_reaction_means_no_reading_rules(stream_brain):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT
    events = await collect(brain)
    assert "reaction_reading" not in names(events)
    assert "REACTION:" not in prompts(brain, "intent")[0]
    assert answer_text(events) == PINNED_ANSWER
    assert "READ_REACTION" not in step_names(steps)


@pytest.mark.parametrize("token", ["", "garbage", "1.deadbeef"])
async def test_bad_token_drops_the_reaction(stream_brain, secret, token):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT
    events = await collect(brain, reaction=reaction(token=token))
    assert "reaction_reading" not in names(events)
    assert answer_text(events) == PINNED_ANSWER
    assert "READ_REACTION" not in step_names(steps)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_a_refused_emoji_is_dropped_and_the_rest_read(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT
    kiss = "👩🏻\u200d❤️\u200d💋\u200d👨🏼"  # one grapheme, 35 bytes: over the limit
    events = await collect(brain, reaction=reaction(emojis=("🤔", kiss, "ok", "👍\u200d")))
    assert [r["mode"] for r in of(events, "reaction_reading")] == ["reading"]
    assert answer_text(events).endswith(PINNED_ANSWER)
    read = [k for a, k in steps if a[3] == "READ_REACTION"]
    assert json.loads(read[0]["observation"])["emojis"] == ["🤔"]
    assert kiss not in prompts(brain, "intent")[0]
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_all_refused_emojis_drop_the_reaction(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT
    events = await collect(brain, reaction=reaction(emojis=("ok", "👍\u200d")))
    assert "reaction_reading" not in names(events)
    assert answer_text(events) == PINNED_ANSWER
    assert "READ_REACTION" not in step_names(steps)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_expired_token_drops_the_reaction(stream_brain, secret):
    from app.core.reactions import REACTION_WINDOW_S, sign

    import time

    brain, _, _ = stream_brain
    brain._llm.intent = READING_INTENT
    old = sign(EARLIER, now=time.time() - REACTION_WINDOW_S - 10)
    events = await collect(brain, reaction=reaction(token=old))
    assert "reaction_reading" not in names(events)
    assert answer_text(events) == PINNED_ANSWER


async def test_one_meaning_is_not_a_choice(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = intent_json(reaction_reading=READING, reaction_meanings=MEANINGS[:1])
    events = await collect(brain, reaction=reaction())
    assert "reaction_reading" not in names(events)
    assert answer_text(events) == PINNED_ANSWER
    assert "READ_REACTION" not in step_names(steps)


async def test_emoji_only_streak_asks_without_reading(stream_brain, secret):
    brain, steps, _ = stream_brain
    # The model ignores the null rule; code still offers no reading.
    brain._llm.intent = READING_INTENT
    events = await collect(brain, query="🤔😂", reaction=reaction(("🤔", "😂")), message_context="emoji_only")
    readings = of(events, "reaction_reading")
    assert len(readings) == 1
    assert readings[0]["mode"] == "no_reading" and readings[0]["reading"] is None
    assert readings[0]["meanings"] == MEANINGS
    expected = streak_line(["🤔", "😂"])
    assert answer_text(events) == expected
    assert of(events, "final_response")[0]["response"] == expected
    assert prompts(brain, "answer") == []
    assert names(events).index("reaction_reading") < names(events).index("token")
    read = [k for a, k in steps if a[3] == "READ_REACTION"]
    assert json.loads(read[0]["observation"])["mode"] == "no_reading"


def assert_message_streak(brain, steps, events, query, emojis):
    readings = of(events, "reaction_reading")
    assert readings == [
        {"trajectory_id": None, "reaction_token": None, "mode": "no_reading", "reading": None, "meanings": MEANINGS}
    ]
    assert names(events).index("reaction_reading") < names(events).index("token")
    assert answer_text(events) == streak_line(emojis)
    assert prompts(brain, "answer") == []
    # The intent step ran first and read the visitor's own message, not an earlier answer.
    intent_prompt = prompts(brain, "intent")[0]
    assert "MESSAGE:" in intent_prompt and "REACTION:" not in intent_prompt
    read = [k for a, k in steps if a[3] == "READ_REACTION"]
    assert len(read) == 1
    observation = json.loads(read[0]["observation"])
    assert observation["read_trajectory_id"] is None and observation["emojis"] == emojis
    assert observation["mode"] == "no_reading" and observation["meanings"] == MEANINGS
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_emoji_only_first_message(stream_brain):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT  # a reading is ignored: a streak never has one
    events = await collect(brain, query="😂", message_context="emoji_only")
    assert_message_streak(brain, steps, events, "😂", ["😂"])


async def test_emoji_only_streak_with_a_forged_token(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = READING_INTENT
    forged = reaction(("🤔",), token="1700000000." + "0" * 64)
    events = await collect(brain, query="😂🔥", reaction=forged, message_context="emoji_only")
    assert_message_streak(brain, steps, events, "😂🔥", ["😂", "🔥"])
    assert EARLIER not in json.dumps(of(events, "reaction_reading"))


@pytest.mark.parametrize("meanings", [[], MEANINGS[:1], [{"text": "x" * 101, "tone": "neutral"}, MEANINGS[0]]])
async def test_streak_with_fewer_than_two_meanings_sends_no_reading(stream_brain, meanings):
    brain, steps, _ = stream_brain
    brain._llm.intent = intent_json(reaction_meanings=meanings)
    events = await collect(brain, query="😂", message_context="emoji_only")
    assert "reaction_reading" not in names(events)
    assert "READ_REACTION" not in step_names(steps)
    assert answer_text(events) == streak_line(["😂"])
    assert prompts(brain, "answer") == []


async def test_old_intent_reply_still_answers(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = "GENERAL_INFO, I think."
    events = await collect(brain, reaction=reaction())
    assert "reaction_reading" not in names(events)
    assert answer_text(events) == PINNED_ANSWER
    assert events[-1] == {"event": "status", "data": "COMPLETED"}

    brain._llm.intent = INTENT_TEXT
    events = await collect(brain, reaction=reaction())
    assert "reaction_reading" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_reading_opens_the_answer_verbatim_and_is_never_flagged(stream_brain, secret):
    brain, steps, rl_agent = stream_brain
    brain._llm.intent = READING_INTENT
    brain._llm.validator = json.dumps({"unsupported": [{"quote": READING}]}, ensure_ascii=False)
    events = await collect(brain, reaction=reaction())
    reading = of(events, "reaction_reading")[0]["reading"]
    text = answer_text(events)
    assert text.startswith(reading + "\n\n")
    assert text == f"{READING}\n\n{PINNED_ANSWER}"
    assert of(events, "final_response")[0]["response"] == text
    assert "flag" not in names(events) and "unchecked" not in names(events)
    checker = prompts(brain, "validate")
    assert len(checker) == 1 and READING not in checker[0] and PINNED_ANSWER in checker[0]
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_purpose_question_holds_the_reading(stream_brain, secret):
    brain, steps, _ = stream_brain
    brain._llm.intent = intent_json(
        reaction_reading=READING,
        reaction_meanings=MEANINGS,
        candidate_purposes=["learn from it", "hire Aldrin"],
    )
    events = await collect(brain, reaction=reaction())
    assert len(of(events, "purposes")) == 1
    assert "reaction_reading" not in names(events)
    assert "READ_REACTION" not in step_names(steps)
    assert READING not in answer_text(events)


async def test_streak_turn_skips_edge_line_purposes_and_check(stream_brain, secret):
    from app.core import brain as brain_module

    brain, steps, rl_agent = stream_brain
    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.95)])
    brain._llm.intent = intent_json(
        reaction_meanings=MEANINGS, candidate_purposes=["learn from it", "hire Aldrin"]
    )
    events = await collect(brain, query="🤔", reaction=reaction(), message_context="emoji_only")
    assert "purposes" not in names(events)
    assert EDGE_LINE not in answer_text(events)
    assert answer_text(events) == streak_line(["🤔"])
    await rl_agent.drain()
    assert prompts(brain, "validate") == []
    checks = [k for a, k in steps if a[3] == "VALIDATE_OUTPUT"]
    assert len(checks) == 1 and json.loads(checks[0]["observation"])["skipped"] == "emoji_only"
    assert "flag" not in names(events) and "unchecked" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


def test_think_route_passes_the_reaction_fields(monkeypatch):
    from unittest.mock import MagicMock

    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.api import brain as brain_api

    calls = []

    async def fake_process(query, session_id=None, temperature=None, stated_purpose=None, **kwargs):
        calls.append(kwargs)
        yield {"event": "status", "data": "COMPLETED"}

    monkeypatch.setattr(brain_api, "brain", MagicMock(process_query=fake_process))
    app = FastAPI()
    app.include_router(brain_api.router, prefix="/brain")
    client = TestClient(app)
    body = {"trajectory_id": EARLIER, "reaction_token": "1.ab", "emojis": ["🤔"], "answer_excerpt": "x"}
    ok = client.post("/brain/think", json={"query": "q", "reaction": body, "context": "emoji_only", "reading_settled": True})
    assert ok.status_code == 200
    assert calls == [{"reaction": body, "message_context": "emoji_only", "reading_settled": True}]
    assert client.post("/brain/think", json={"query": "q"}).status_code == 200
    assert calls[-1] == {"reaction": None, "message_context": "worded", "reading_settled": False}
    # A refused emoji is dropped; the valid ones still reach the brain.
    kiss = "👩🏻\u200d❤️\u200d💋\u200d👨🏼"
    mixed = {**body, "emojis": ["🤔", kiss, "ok", "👍\u200d"]}
    assert client.post("/brain/think", json={"query": "q", "reaction": mixed}).status_code == 200
    assert calls[-1]["reaction"] == body
    # A reaction problem never refuses the turn: the reaction is dropped, the answer streams.
    for bad in [
        {**body, "emojis": []},
        {**body, "emojis": ["ok"]},
        {**body, "emojis": [kiss]},
        {**body, "emojis": ["🤔"] * 6},
        {**body, "answer_excerpt": "x" * 501},
        {**body, "trajectory_id": "bad id"},
        {**body, "reaction_token": "1.a\x00b"},
        "not an object",
    ]:
        assert client.post("/brain/think", json={"query": "q", "reaction": bad}).status_code == 200, repr(bad)
        assert calls[-1]["reaction"] is None
    assert client.post("/brain/think", json={"query": "q", "context": "loud"}).status_code == 422


async def test_rin_reacts_only_once_settled(stream_brain):
    from app.core.reaction_reading import EMOJI_VOICE_RULE, RIN_REACTION_RULES

    brain, _, _ = stream_brain
    brain._llm.intent = intent_json(rin_reaction="💡")
    events = await collect(brain, reading_settled=False)
    assert "rin_reaction" not in names(events)
    assert EMOJI_VOICE_RULE not in prompts(brain, "answer")[0]
    assert RIN_REACTION_RULES not in prompts(brain, "intent")[0]

    brain._llm.seen.clear()
    events = await collect(brain, reading_settled=True)
    assert of(events, "rin_reaction") == [{"emoji": "💡"}]
    assert names(events).index("rin_reaction") < names(events).index("token")
    assert EMOJI_VOICE_RULE in prompts(brain, "answer")[0]
    assert RIN_REACTION_RULES in prompts(brain, "intent")[0]


async def test_a_streak_never_reacts_even_when_settled(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.intent = intent_json(rin_reaction="💡")
    events = await collect(brain, query="😂", message_context="emoji_only", reading_settled=True)
    assert "rin_reaction" not in names(events)
    assert answer_text(events) == streak_line(["😂"])


async def test_invalid_rin_reaction_is_dropped(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.intent = intent_json(rin_reaction="ok")
    events = await collect(brain, reading_settled=True)
    assert "rin_reaction" not in names(events)
    assert answer_text(events) == PINNED_ANSWER


async def test_emotion_event_on_the_brain_path(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.intent = intent_json(emotion="thinking")
    events = await collect(brain)
    assert of(events, "emotion") == [{"emotion": "thinking"}]
    assert names(events).index("emotion") < names(events).index("token")
    assert '"emotion"' in prompts(brain, "intent")[0]

    brain._llm.intent = intent_json(emotion="furious")
    events = await collect(brain)
    assert "emotion" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_docs_context_and_message_context_stay_apart(stream_brain, secret):
    brain, _, rl_agent = stream_brain
    brain._llm.intent = READING_INTENT
    seen = []
    original = brain.run_validator

    async def spy(state):
        seen.append(state)
        return await original(state)

    brain.run_validator = spy
    try:
        await collect(brain, reaction=reaction())
        await rl_agent.drain()
    finally:
        del brain.run_validator
    assert len(seen) == 1
    assert isinstance(seen[0]["context"], list) and seen[0]["context"]  # the retrieved docs
    assert seen[0]["message_context"] == "worded"


async def test_a_streak_turn_reports_its_reply_node(stream_brain):
    brain, _, _ = stream_brain
    events = await collect(brain, query="😂", message_context="emoji_only")
    nodes = [e["data"] for e in events if e["event"] == "node_start"]
    assert nodes == ["ANALYZE INTENT", "STREAK REPLY"]


@pytest.mark.parametrize("bad_reading", [None, "", "line one\nline two", "hidden‮ text?"])
async def test_worded_turn_without_a_reading_still_offers_meanings(stream_brain, secret, bad_reading):
    brain, steps, _ = stream_brain
    brain._llm.intent = intent_json(reaction_reading=bad_reading, reaction_meanings=MEANINGS)
    attached = reaction()
    events = await collect(brain, reaction=attached)
    assert of(events, "reaction_reading") == [
        {
            "trajectory_id": EARLIER,
            "reaction_token": attached["reaction_token"],
            "mode": "no_reading",
            "reading": None,
            "meanings": MEANINGS,
        }
    ]
    # No prefix at all: the first token is the answer's, with no empty line before it.
    tokens = of(events, "token")
    assert answer_text(events) == PINNED_ANSWER
    assert tokens[0].strip() and not tokens[0].startswith("\n")
    assert of(events, "final_response")[0]["response"] == PINNED_ANSWER
    assert "Do not repeat it" not in prompts(brain, "answer")[0]
    read = [k for a, k in steps if a[3] == "READ_REACTION"]
    assert json.loads(read[0]["observation"])["mode"] == "no_reading"


async def test_trajectory_ids_carry_twelve_hex_characters(stream_brain):
    # Reactions key their state, cap and token on this id, so six hex (16.7M ids) was too few.
    import re

    brain, _, _ = stream_brain
    events = await collect(brain)
    (final,) = of(events, "final_response")
    assert re.fullmatch(r"brain_[0-9a-f]{12}", final["trajectory_id"]), final["trajectory_id"]
