import asyncio
from unittest.mock import AsyncMock, MagicMock

from fastapi.testclient import TestClient

import main


async def _never():
    await asyncio.Event().wait()


def _patch(monkeypatch, *, docs):
    indexer = MagicMock(init_vector_store=AsyncMock(), index_docs_folder=docs)
    monkeypatch.setattr(main, "indexer", indexer)
    monkeypatch.setattr(main, "index_strapi", AsyncMock(return_value={"indexed": 0}))
    monkeypatch.setattr(main, "reflect_db", AsyncMock())
    monkeypatch.setattr(main, "brain", MagicMock(sync_prompts_to_strapi=AsyncMock()))
    monkeypatch.setattr(main, "start_heartbeat", _never)
    monkeypatch.delenv("GITHUB_REPO", raising=False)
    monkeypatch.delenv("PORTFOLIO_URL", raising=False)
    monkeypatch.setitem(main.INDEX_STATE, "status", "pending")
    monkeypatch.setitem(main.INDEX_STATE, "finished_at", None)


async def test_lifespan_yields_before_indexing_finishes(monkeypatch):
    gate = asyncio.Event()

    async def slow(_path):
        await gate.wait()

    _patch(monkeypatch, docs=slow)
    async with main.lifespan(main.app):
        assert not gate.is_set()
        assert not main.app.state.index_task.done()
        gate.set()
        await main.app.state.index_task


async def test_index_state_reports_done(monkeypatch):
    gate = asyncio.Event()

    async def slow(_path):
        await gate.wait()

    _patch(monkeypatch, docs=slow)
    async with main.lifespan(main.app):
        await asyncio.sleep(0)
        assert main.INDEX_STATE["status"] == "running"
        gate.set()
        await main.app.state.index_task
        assert main.INDEX_STATE["status"] == "done"
        assert main.INDEX_STATE["finished_at"]


async def test_index_failure_is_reported_not_raised(monkeypatch):
    _patch(monkeypatch, docs=AsyncMock(side_effect=RuntimeError("boom")))
    monkeypatch.setenv("PORTFOLIO_URL", "https://site.test")
    async with main.lifespan(main.app):
        await main.app.state.index_task
    assert main.INDEX_STATE["status"] == "failed"
    main.index_strapi.assert_awaited_once()  # a failed step never skips the next


def test_health_reports_index_status():
    body = TestClient(main.app).get("/health").json()
    assert body["status"] == "UP"
    assert body["index"] in {"pending", "running", "done", "failed"}
