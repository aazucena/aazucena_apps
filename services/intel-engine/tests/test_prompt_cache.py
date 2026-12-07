import pytest
from langchain_core.prompts import ChatPromptTemplate

from app.core.brain import PROMPT_TTL_S, IntelBrain


class CountingClient:
    def __init__(self):
        self.calls = 0

    def pull_prompt(self, name):
        self.calls += 1
        return ChatPromptTemplate.from_messages([("system", f"hub {name} {self.calls}")])


class RaisingClient:
    def pull_prompt(self, name):
        raise RuntimeError("hub down")


@pytest.fixture
def brain(monkeypatch):
    monkeypatch.setenv("LANGCHAIN_API_KEY", "test-key")
    b = IntelBrain()
    now = [1000.0]
    b._clock = lambda: now[0]
    b.now = now
    return b


def test_prompt_fetched_once_within_ttl(brain):
    client = CountingClient()
    brain.ls_client = client
    first = brain._get_prompt("x", "fallback")
    second = brain._get_prompt("x", "fallback")
    assert client.calls == 1
    assert first is second
    brain.now[0] += PROMPT_TTL_S + 1
    brain._get_prompt("x", "fallback")
    assert client.calls == 2


def test_prompt_hub_error_uses_fallback(brain):
    brain.ls_client = RaisingClient()
    template = brain._get_prompt("x", "fallback text")
    assert "fallback text" in str(template)


def test_prompt_hub_error_returns_stale_cache(brain):
    client = CountingClient()
    brain.ls_client = client
    cached = brain._get_prompt("x", "fallback")
    brain.now[0] += PROMPT_TTL_S + 1
    brain.ls_client = RaisingClient()
    assert brain._get_prompt("x", "fallback") is cached
