import json

import pytest

from app.core.brain import brain as brain_singleton  # noqa: F401
from tests.test_brain_streaming import QUERY, stream_brain  # noqa: F401


def names(events):
    return [e["event"] for e in events]


async def run(brain):
    return [event async for event in brain.process_query(QUERY)]


def checks(steps):
    return [(a, k) for a, k in steps if a[3] == "VALIDATE_OUTPUT"]


async def test_flags_follow_final_response(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.validator = '{"unsupported": [{"quote": "grounded reply"}]}'
    events = await run(brain)
    order = [n for n in names(events) if n in ("final_response", "flag", "unchecked")]
    assert order == ["final_response", "flag"]
    flag = next(e for e in events if e["event"] == "flag")
    assert json.loads(flag["data"]) == {"quote": "grounded reply"}
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_no_flags_means_no_flag_events(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.validator = '{"unsupported": []}'
    events = await run(brain)
    assert "flag" not in names(events) and "unchecked" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_malformed_check_sends_unchecked(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.validator = "VALID"
    events = await run(brain)
    unchecked = [e for e in events if e["event"] == "unchecked"]
    assert len(unchecked) == 1 and json.loads(unchecked[0]["data"]) == {"reason": "error"}
    assert "flag" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_failed_check_sends_unchecked(stream_brain, monkeypatch):
    brain, _, _ = stream_brain

    async def boom(state):
        raise RuntimeError("model down")

    monkeypatch.setattr(brain, "run_validator", boom)
    events = await run(brain)
    unchecked = [e for e in events if e["event"] == "unchecked"]
    assert len(unchecked) == 1 and json.loads(unchecked[0]["data"]) == {"reason": "error"}
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_slow_check_sends_unchecked(stream_brain, monkeypatch):
    brain, steps, rl_agent = stream_brain
    monkeypatch.setenv("VALIDATE_TIMEOUT_S", "0.05")
    brain._llm.validator_delay_s = 0.5
    events = await run(brain)
    unchecked = [e for e in events if e["event"] == "unchecked"]
    assert len(unchecked) == 1 and json.loads(unchecked[0]["data"]) == {"reason": "timeout"}
    assert events[-1] == {"event": "status", "data": "COMPLETED"}
    assert checks(steps) == []
    await rl_agent.drain()
    assert len(checks(steps)) == 1  # the held task finished and was recorded


async def test_check_still_recorded_when_client_leaves(stream_brain):
    brain, steps, rl_agent = stream_brain
    stream = brain.process_query(QUERY)
    async for event in stream:
        if event["event"] == "final_response":
            await stream.aclose()
            break
    await rl_agent.drain()
    assert len(checks(steps)) == 1


async def test_check_reads_docs_too(stream_brain):
    brain, _, _ = stream_brain
    await run(brain)
    prompt = next(m for kind, m in brain._llm.seen if kind == "validate")
    text = "\n".join(str(m.content) for m in prompt)
    assert "Fake content about the first project." in text
    assert "https://example.test/one" in text


async def test_invented_quotes_are_dropped_and_counted(stream_brain):
    brain, steps, rl_agent = stream_brain
    brain._llm.validator = json.dumps(
        {"unsupported": [{"quote": "grounded reply"}, {"quote": "words Rin never wrote"}]}
    )
    events = await run(brain)
    flags = [json.loads(e["data"]) for e in events if e["event"] == "flag"]
    assert flags == [{"quote": "grounded reply"}]
    await rl_agent.drain()
    (args, kwargs), = checks(steps)
    assert json.loads(kwargs["observation"])["dropped_quotes"] == 1
    assert args[2]["flags"] == ["grounded reply"]
