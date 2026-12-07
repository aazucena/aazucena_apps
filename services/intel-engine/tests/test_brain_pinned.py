import json

import pytest

from scripts.perf.fakes import PINNED_ANSWER, install_fakes, install_memory_graph

QUERY = "what do you build?"


@pytest.fixture
def pinned_brain(monkeypatch):
    from app.core import brain as brain_module

    brain, retriever, rl_agent = brain_module.brain, brain_module.retriever, brain_module.rl_agent
    # Snapshot what the fakes overwrite so monkeypatch puts it back.
    for obj, name in [
        (brain, "_llm"),
        (brain, "_get_prompt"),
        (brain, "_compiled_graph"),
        (brain, "setup"),
        (brain, "checkpointer"),
        (retriever, "find_relevant_docs"),
        (retriever, "_embedder"),
    ]:
        monkeypatch.setattr(obj, name, getattr(obj, name))
    install_fakes(brain, retriever, delay_s=0)
    install_memory_graph(brain)
    brain.checkpointer = None

    steps = []
    monkeypatch.setattr(rl_agent, "_send_ai_event", lambda *a, **k: None)
    monkeypatch.setattr(rl_agent, "_send_step", lambda *a, **k: steps.append((a, k)))
    return brain, steps


def brain_module_rl():
    from app.core.rl_agent import rl_agent

    return rl_agent


async def run(brain):
    return [event async for event in brain.process_query(QUERY)]


async def test_final_answer_is_pinned(pinned_brain):
    brain, _ = pinned_brain
    events = await run(brain)
    finals = [e for e in events if e["event"] == "final_response"]
    assert len(finals) == 1
    assert json.loads(finals[0]["data"])["response"] == PINNED_ANSWER


async def test_node_order_is_pinned(pinned_brain):
    brain, _ = pinned_brain
    events = await run(brain)
    nodes = [e["data"] for e in events if e["event"] == "node_start"]
    assert nodes == [
        "ANALYZE INTENT",
        "EXPERT DISPATCHER",
        "RETRIEVE KNOWLEDGE",
        "GENERATE RESPONSE",
    ]


async def test_validator_verdict_reaches_telemetry(pinned_brain):
    brain, steps = pinned_brain
    await run(brain)
    await brain_module_rl().drain()
    verdicts = [(a, k) for a, k in steps if a[3] == "VALIDATE_OUTPUT"]
    assert len(verdicts) == 1
    assert verdicts[0][0][2]["is_valid"] is True
