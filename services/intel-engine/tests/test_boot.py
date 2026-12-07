import asyncio
from unittest.mock import AsyncMock, MagicMock

import main


async def _never():
    await asyncio.Event().wait()


def _patch_boot(monkeypatch, *, docs_error: Exception | None = None):
    indexer = MagicMock(
        init_vector_store=AsyncMock(),
        index_github_docs=AsyncMock(side_effect=docs_error),
        index_docs_folder=AsyncMock(side_effect=docs_error),
    )
    strapi = AsyncMock(return_value={"indexed": 0})
    monkeypatch.setattr(main, "indexer", indexer)
    monkeypatch.setattr(main, "index_strapi", strapi)
    monkeypatch.setattr(main, "reflect_db", AsyncMock())
    monkeypatch.setattr(main, "brain", MagicMock(sync_prompts_to_strapi=AsyncMock()))
    monkeypatch.setattr(main, "start_heartbeat", _never)
    monkeypatch.setenv("GITHUB_REPO", "o/r")
    monkeypatch.setenv("PORTFOLIO_URL", "https://site.test")
    return indexer, strapi


async def test_a_docs_failure_at_boot_still_runs_the_strapi_sync(monkeypatch, capsys):
    indexer, strapi = _patch_boot(monkeypatch, docs_error=RuntimeError("github down"))
    async with main.lifespan(main.app):
        await main.app.state.index_task
    indexer.index_github_docs.assert_awaited_once()
    strapi.assert_awaited_once()
    assert "github down" in capsys.readouterr().out


async def test_a_strapi_failure_at_boot_is_logged_not_fatal(monkeypatch, capsys):
    _, strapi = _patch_boot(monkeypatch)
    strapi.side_effect = RuntimeError("export down")
    async with main.lifespan(main.app):
        await main.app.state.index_task
    out = capsys.readouterr().out
    assert "export down" in out
    assert "FATAL" not in out
