import re
from pathlib import Path
from unittest.mock import AsyncMock

from conftest import ENGINE_DIR


async def test_brain_retrieval_asks_for_public_rows_only(monkeypatch):
    from app.core import brain as brain_module

    recorder = AsyncMock(return_value=[])
    monkeypatch.setattr(brain_module.retriever, "find_relevant_docs", recorder)
    state = {"query": "q", "session_id": "s", "trajectory_id": "t", "steps_count": 0}
    await brain_module.brain.node_retrieve_knowledge(state)
    recorder.assert_awaited_once()
    assert recorder.call_args.kwargs.get("include_internal", False) is False


def test_no_engine_code_passes_include_internal_true():
    files = [*(ENGINE_DIR / "app").rglob("*.py"), ENGINE_DIR / "main.py"]
    pattern = re.compile(r"include_internal\s*=\s*True")
    offenders = [str(f.relative_to(ENGINE_DIR)) for f in files if pattern.search(f.read_text())]
    assert offenders == [], f"internal docs must not reach visitors: {offenders}"


async def test_brain_telemetry_names_the_embedder_the_retriever_uses(monkeypatch):
    from app.core import brain as brain_module

    class Embedder:
        model_id = "alibaba/qwen3-embedding-0.6b"

    monkeypatch.setattr(brain_module.retriever, "_embedder", Embedder())
    monkeypatch.setattr(brain_module.retriever, "find_relevant_docs", AsyncMock(return_value=[]))
    events, steps = [], []
    monkeypatch.setattr(brain_module.rl_agent, "_send_ai_event", lambda *a, **k: events.append(a))
    monkeypatch.setattr(brain_module.rl_agent, "_send_step", lambda *a, **k: steps.append(k))
    state = {"query": "q", "session_id": "s", "trajectory_id": "t", "steps_count": 0}
    await brain_module.brain.node_retrieve_knowledge(state)
    assert events[0][0] == "alibaba/qwen3-embedding-0.6b"
    assert "alibaba/qwen3-embedding-0.6b" in steps[0]["observation"]
    assert "nomic" not in steps[0]["observation"]


def test_brain_expert_registry_is_the_public_set():
    from app.core import brain as brain_module

    # Rin talks to public visitors, so every expert's output reaches a public
    # context. The auditor (container file tree) and fiscal (spend) were removed
    # for that reason; adding an expert back must change this list on purpose.
    ids = [e["id"] for e in brain_module.brain.experts]
    assert ids == ["librarian", "sage", "architect", "chronicler", "navigator"]
