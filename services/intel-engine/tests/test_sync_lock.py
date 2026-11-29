import asyncio

import app.services.indexer as indexer_module
import app.services.strapi_source as strapi_module
from app.services.indexer import KnowledgeIndexer
from app.services.strapi_source import index_strapi


def _slow(log: list[str], name: str):
    async def run(*args, **kwargs):
        log.append(f"{name} start")
        await asyncio.sleep(0.05)
        log.append(f"{name} end")
        return {}

    return run


def _never_overlap(log: list[str]) -> bool:
    running = 0
    for event in log:
        running += 1 if event.endswith("start") else -1
        if running > 1:
            return False
    return True


async def test_two_strapi_syncs_never_run_at_once(monkeypatch):
    log: list[str] = []
    monkeypatch.setattr(strapi_module, "_index_strapi", _slow(log, "strapi"))
    await asyncio.gather(index_strapi(), index_strapi())
    assert len(log) == 4
    assert _never_overlap(log)


async def test_docs_syncs_share_one_lock(monkeypatch):
    log: list[str] = []
    monkeypatch.setattr(KnowledgeIndexer, "_index_github_docs", _slow(log, "github"))
    monkeypatch.setattr(KnowledgeIndexer, "_index_docs_folder", _slow(log, "folder"))
    indexer = KnowledgeIndexer()
    await asyncio.gather(
        indexer.index_github_docs(), indexer.index_github_docs(), indexer.index_docs_folder("/app/data")
    )
    assert len(log) == 6
    assert _never_overlap(log)


async def test_docs_and_strapi_syncs_may_run_together(monkeypatch):
    log: list[str] = []
    monkeypatch.setattr(strapi_module, "_index_strapi", _slow(log, "strapi"))
    monkeypatch.setattr(KnowledgeIndexer, "_index_github_docs", _slow(log, "github"))
    await asyncio.gather(index_strapi(), KnowledgeIndexer().index_github_docs())
    assert log[:2] in (["strapi start", "github start"], ["github start", "strapi start"])


def test_locks_follow_the_running_loop():
    """A lock held in one event loop must not break a later loop (each test gets its own)."""
    from app.services.sync_lock import sync_lock

    async def hold_twice():
        lock = sync_lock("docs")
        async with lock:
            waiter = asyncio.create_task(lock.acquire())
            await asyncio.sleep(0)
        await waiter
        lock.release()

    asyncio.run(hold_twice())
    asyncio.run(hold_twice())
