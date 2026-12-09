import json

from scripts.perf.fakes import install_fakes

from app.core.keeper import EDGE_LINE
from tests.test_brain_edges import collect
from tests.test_brain_purposes import intent_json
from tests.test_brain_relevance import doc
from tests.test_brain_streaming import stream_brain  # noqa: F401

EDGE_SENTENCES = [
    "Nothing in the record I keep is close to this.",
    "Aldrin can answer it: [contact him](/contact).",
]


def names(events):
    return [e["event"] for e in events]


def checks(steps):
    return [(a, k) for a, k in steps if a[3] == "VALIDATE_OUTPUT"]


def nothing_close(brain):
    from app.core import brain as brain_module

    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.95)])


async def test_edge_line_is_never_flagged(stream_brain):
    brain, _, _ = stream_brain
    nothing_close(brain)
    brain._llm.validator = json.dumps({"unsupported": [{"quote": q} for q in EDGE_SENTENCES]})
    events = await collect(brain)
    assert "flag" not in names(events) and "unchecked" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_checker_prompt_has_no_edge_line(stream_brain):
    brain, _, _ = stream_brain
    nothing_close(brain)
    await collect(brain)
    prompt = next(m for kind, m in brain._llm.seen if kind == "validate")
    text = "\n".join(str(m.content) for m in prompt)
    assert "contact him" not in text and EDGE_SENTENCES[0] not in text
    assert "grounded reply" in text


async def test_nothing_close_still_flags_other_claims(stream_brain):
    brain, _, _ = stream_brain
    nothing_close(brain)
    brain._llm.validator = json.dumps(
        {"unsupported": [{"quote": "grounded reply"}, {"quote": EDGE_SENTENCES[0]}]}
    )
    events = await collect(brain)
    flags = [json.loads(e["data"]) for e in events if e["event"] == "flag"]
    assert flags == [{"quote": "grounded reply"}]


async def test_purpose_question_runs_no_check(stream_brain):
    brain, steps, rl_agent = stream_brain
    brain._llm.intent = intent_json(None, ["learn from it", "hire Aldrin"])
    brain._llm.validator = '{"unsupported": [{"quote": "grounded reply"}]}'
    events = await collect(brain)
    assert "purposes" in names(events)
    assert not [kind for kind, _ in brain._llm.seen if kind == "validate"]
    assert "flag" not in names(events) and "unchecked" not in names(events)
    assert events[-1] == {"event": "status", "data": "COMPLETED"}
    await rl_agent.drain()
    (args, kwargs), = checks(steps)
    assert json.loads(kwargs["observation"])["skipped"] == "asking"


def test_edge_line_constant_holds_the_sentences():
    assert all(s in EDGE_LINE for s in EDGE_SENTENCES)
