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
