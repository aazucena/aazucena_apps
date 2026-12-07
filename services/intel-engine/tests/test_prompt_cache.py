import pytest

from app.core import brain as brain_module
from app.core.brain import IntelBrain


class RaisingClient:
    def pull_prompt(self, name):
        raise RuntimeError("hub down")


def test_langsmith_prompt_cache_is_configured_for_five_minutes(monkeypatch):
    calls = []
    monkeypatch.setattr(
        brain_module, "configure_global_prompt_cache", lambda **kw: calls.append(kw), raising=False
    )
    brain_module.configure_prompt_cache()
    assert calls == [{"ttl_seconds": 300}]


def test_prompt_hub_error_uses_fallback(monkeypatch):
    monkeypatch.setenv("LANGCHAIN_API_KEY", "test-key")
    brain = IntelBrain()
    brain.ls_client = RaisingClient()
    template = brain._get_prompt("x", "fallback text")
    assert "fallback text" in str(template)
