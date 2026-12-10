import json

import pytest

from scripts.perf.fakes import INTENT_TEXT, PINNED_ANSWER, install_fakes

QUERY = "what do you build?"


@pytest.fixture
def stream_brain(monkeypatch):
    from app.core import brain as brain_module

    brain, retriever, rl_agent = brain_module.brain, brain_module.retriever, brain_module.rl_agent
    for obj, name in [
        (brain, "_llm"),
        (brain, "_get_prompt"),
        (brain, "_compiled_graph"),
        (retriever, "find_relevant_docs"),
        (retriever, "_embedder"),
    ]:
        monkeypatch.setattr(obj, name, getattr(obj, name))
    install_fakes(brain, retriever, delay_s=0)
    brain._compiled_graph = None

    steps = []
    monkeypatch.setattr(rl_agent, "_send_ai_event", lambda *a, **k: None)
    monkeypatch.setattr(rl_agent, "_send_step", lambda *a, **k: steps.append((a, k)))
    return brain, steps, rl_agent


async def run(brain):
    return [event async for event in brain.process_query(QUERY)]


def tokens(events):
    return [e["data"] for e in events if e["event"] == "token"]


async def test_tokens_stream_before_final_response(stream_brain):
    brain, _, _ = stream_brain
    events = await run(brain)
    names = [e["event"] for e in events]
    toks = tokens(events)
    assert len(toks) >= 2
    final_at = names.index("final_response")
    assert all(i < final_at for i, n in enumerate(names) if n == "token")
    assert "".join(json.loads(d) for d in toks) == PINNED_ANSWER
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_only_generate_node_streams(stream_brain):
    brain, _, _ = stream_brain
    events = await run(brain)
    joined = "".join(json.loads(d) for d in tokens(events))
    assert "GENERAL_INFO" not in joined and "fake reasoning" not in joined
    assert INTENT_TEXT not in joined
    assert "VALID" not in joined.replace("PINNED ANSWER", "")
    nodes = [e["data"] for e in events if e["event"] == "node_start"]
    assert nodes == ["ANALYZE INTENT", "EXPERT DISPATCHER", "RETRIEVE KNOWLEDGE", "GENERATE RESPONSE"]


async def test_token_with_newline_survives(stream_brain):
    brain, _, _ = stream_brain
    from scripts.perf.fakes import make_fake_llm

    brain._llm = make_fake_llm(0, "line one\nline two")
    events = await run(brain)
    assert "".join(json.loads(d) for d in tokens(events)) == "line one\nline two"


async def test_validator_runs_after_the_answer(stream_brain):
    brain, steps, rl_agent = stream_brain
    seen_at_final = []
    async for event in brain.process_query(QUERY):
        if event["event"] == "final_response":
            seen_at_final = [a[3] for a, _ in steps]
    assert "VALIDATE_OUTPUT" not in seen_at_final
    await rl_agent.drain()
    verdicts = [(a, k) for a, k in steps if a[3] == "VALIDATE_OUTPUT"]
    assert len(verdicts) == 1
    assert verdicts[0][0][2]["is_valid"] is True


async def test_validator_runs_when_client_disconnects_at_final_response(stream_brain):
    brain, steps, rl_agent = stream_brain
    stream = brain.process_query(QUERY)
    async for event in stream:
        if event["event"] == "final_response":
            await stream.aclose()  # a visitor closing the tab as the answer lands
            break
    await rl_agent.drain()
    assert [a[3] for a, _ in steps].count("VALIDATE_OUTPUT") == 1


async def test_no_postgres_checkpointer(monkeypatch):
    from app.core import brain as brain_module

    monkeypatch.setattr(brain_module.brain, "_compiled_graph", None)
    monkeypatch.setattr(brain_module, "DATABASE_URL", "postgresql://x@127.0.0.1:1/none", raising=False)
    graph = await brain_module.brain.get_graph()
    assert graph.checkpointer is None
    assert not hasattr(brain_module.brain, "pool")


async def test_final_response_carries_reaction_token(stream_brain, monkeypatch):
    brain, _, _ = stream_brain
    monkeypatch.setenv("REACTION_SECRET", "s")
    events = await run(brain)
    final = json.loads(next(e["data"] for e in events if e["event"] == "final_response"))
    issued, mac = final["reaction_token"].split(".")
    assert issued.isdigit() and len(issued) == 10
    assert len(mac) == 64
    int(mac, 16)

    monkeypatch.delenv("REACTION_SECRET")
    events = await run(brain)
    final = json.loads(next(e["data"] for e in events if e["event"] == "final_response"))
    assert "reaction_token" in final and final["reaction_token"] is None
