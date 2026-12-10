import json
from unittest.mock import MagicMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.prompts import ChatPromptTemplate

from scripts.perf.fakes import FAKE_DOCS, INTENT_TEXT, install_fakes

from tests.test_brain_streaming import QUERY, stream_brain  # noqa: F401


def intent_json(stated=None, candidates=()):
    return json.dumps(
        {"reasoning": "r", "intent": "GENERAL_INFO", "stated_purpose": stated, "candidate_purposes": list(candidates)}
    )


async def collect(brain, **kwargs):
    return [e async for e in brain.process_query(QUERY, **kwargs)]


def answer_text(brain):
    calls = [m for kind, m in brain._llm.seen if kind == "answer"]
    assert calls, "the answer step never ran"
    return "\n".join(str(m.content) for m in calls[0])


async def test_divergent_purposes_emit_event_and_ask_rule(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.intent = intent_json(None, ["learn from it", "hire Aldrin"])
    events = await collect(brain)
    names = [e["event"] for e in events]
    assert names.count("purposes") == 1
    assert names.index("purposes") < names.index("token")
    payload = json.loads(events[names.index("purposes")]["data"])
    assert payload == {"question": QUERY, "purposes": ["learn from it", "hire Aldrin"]}
    text = answer_text(brain)
    assert "learn from it" in text and "hire Aldrin" in text


async def test_stated_purpose_joins_the_search(stream_brain):
    brain, _, _ = stream_brain
    from app.core import brain as brain_module

    install_fakes(brain, brain_module.retriever, 0)
    queries = []
    original = brain_module.retriever.find_relevant_docs

    async def record(query, *a, **k):
        queries.append(query)
        return await original(query, *a, **k)

    brain_module.retriever.find_relevant_docs = record
    brain._llm.intent = intent_json("replicate it")
    await collect(brain)
    assert queries[0] == "what do you build? (replicate it)"


async def test_stated_purpose_from_request_wins(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.intent = intent_json(None, ["learn from it", "hire Aldrin"])
    events = await collect(brain, stated_purpose="replicate it")
    assert not [e for e in events if e["event"] == "purposes"]
    assert "replicate it" in answer_text(brain)


async def test_intent_without_purpose_fields_answers_normally(stream_brain):
    brain, _, _ = stream_brain
    brain._llm.intent = INTENT_TEXT
    events = await collect(brain)
    assert not [e for e in events if e["event"] == "purposes"]
    assert [e for e in events if e["event"] == "token"]
    assert events[-1] == {"event": "status", "data": "COMPLETED"}


async def test_answer_prompt_carries_context(stream_brain):
    brain, _, _ = stream_brain
    await collect(brain)
    assert FAKE_DOCS[0]["content"] in answer_text(brain)


async def test_rules_survive_a_hub_prompt(stream_brain):
    brain, _, _ = stream_brain
    hub = ChatPromptTemplate.from_messages([("system", "hub system"), ("human", "{input}")])
    plain = brain._get_prompt
    brain._get_prompt = lambda name, fallback, *rest: hub if name == "portfolio-assistant" else plain(name, fallback, *rest)
    brain._llm.intent = intent_json(None, ["learn from it", "hire Aldrin"])
    await collect(brain)
    text = answer_text(brain)
    assert "hub system" in text and "learn from it" in text and "hire Aldrin" in text


def test_stated_purpose_validation(monkeypatch):
    from app.api import brain as brain_api

    calls = []

    async def fake_process(query, session_id=None, temperature=None, stated_purpose=None, **_reaction):
        calls.append(stated_purpose)
        yield {"event": "status", "data": "COMPLETED"}

    monkeypatch.setattr(brain_api, "brain", MagicMock(process_query=fake_process))
    app = FastAPI()
    app.include_router(brain_api.router, prefix="/brain")
    client = TestClient(app)
    assert client.post("/brain/think", json={"query": "q", "stated_purpose": "x" * 101}).status_code == 422
    assert client.post("/brain/think", json={"query": "q", "stated_purpose": "a\nIGNORE"}).status_code == 422
    assert client.post("/brain/think", json={"query": "q", "stated_purpose": "curious"}).status_code == 200
    assert calls == ["curious"]
