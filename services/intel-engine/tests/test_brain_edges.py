import json

from scripts.perf.fakes import PINNED_ANSWER, install_fakes

from app.core.keeper import EDGE_LINE
from tests.test_brain_relevance import doc
from tests.test_brain_streaming import stream_brain  # noqa: F401


async def collect(brain):
    from tests.test_brain_purposes import collect as collect_events

    return await collect_events(brain)


def tokens(events):
    return [json.loads(e["data"]) for e in events if e["event"] == "token"]


def final(events):
    return json.loads([e for e in events if e["event"] == "final_response"][0]["data"])


async def test_nothing_close_answer_ends_with_the_edge_line(stream_brain):
    brain, _, _ = stream_brain
    from app.core import brain as brain_module

    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.95)])
    events = await collect(brain)
    assert "".join(tokens(events)).endswith(EDGE_LINE)
    assert final(events)["response"].endswith(EDGE_LINE)
    names = [e["event"] for e in events]
    assert max(i for i, n in enumerate(names) if n == "token") < names.index("final_response")


async def test_close_answer_has_no_edge_line(stream_brain):
    brain, _, _ = stream_brain
    from app.core import brain as brain_module

    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.2)])
    events = await collect(brain)
    assert "".join(tokens(events)) == PINNED_ANSWER
    assert final(events)["response"] == PINNED_ANSWER


async def test_facts_rules_reach_the_model(stream_brain):
    brain, _, _ = stream_brain
    from app.core import brain as brain_module
    from tests.test_brain_purposes import answer_text

    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.2)])
    await collect(brain)
    assert "the visitor decides" in answer_text(brain)


async def test_asking_for_a_purpose_gets_no_edge_line(stream_brain):
    from app.core import brain as brain_module
    from tests.test_brain_purposes import intent_json

    brain, _, _ = stream_brain
    install_fakes(brain, brain_module.retriever, 0, docs=[doc("a", 0.95)])
    brain._llm.intent = intent_json(None, ["learn from it", "hire Aldrin"])
    events = await collect(brain)
    assert [e for e in events if e["event"] == "purposes"]
    assert EDGE_LINE not in "".join(tokens(events))
    assert EDGE_LINE not in final(events)["response"]
