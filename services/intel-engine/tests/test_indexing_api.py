from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import indexing
from app.services.embedder import EmbeddingError


@pytest.fixture
def client(monkeypatch):
    app = FastAPI()
    app.include_router(indexing.router, prefix="/knowledge")
    monkeypatch.setattr(indexing, "retriever", MagicMock(find_relevant_docs=AsyncMock(return_value=[])))
    monkeypatch.setattr(
        indexing,
        "indexer",
        MagicMock(index_github_docs=AsyncMock(), index_docs_folder=AsyncMock()),
    )
    monkeypatch.setenv("GITHUB_REPO", "o/r")
    return TestClient(app)


def test_search_get_is_public_only_and_returns_links(client):
    row = {"content": "c", "source": "s", "title": "T", "url": "https://x", "type": "docs", "distance": 0.1}
    indexing.retriever.find_relevant_docs.return_value = [row]
    response = client.get("/knowledge/search", params={"q": "hi"})
    assert response.json() == {"results": [row]}
    assert indexing.retriever.find_relevant_docs.call_args.kwargs["include_internal"] is False
    client.post("/knowledge/search", json={"query": "hi"})
    assert indexing.retriever.find_relevant_docs.call_args.kwargs["include_internal"] is False


def test_sync_builds_rows_for_a_named_embedder(client, monkeypatch):
    fake = object()
    get = MagicMock(return_value=fake)
    monkeypatch.setattr(indexing, "get_embedder", get)
    response = client.post("/knowledge/sync", params={"target": "docs", "embedder": "gateway"})
    assert response.status_code == 200
    get.assert_called_once_with("gateway")
    indexing.indexer.index_github_docs.assert_awaited_once_with(force=False, embedder=fake)


def test_sync_without_an_embedder_uses_the_current_one(client):
    assert client.post("/knowledge/sync", params={"target": "docs", "force": "true"}).status_code == 200
    indexing.indexer.index_github_docs.assert_awaited_once_with(force=True, embedder=None)


def test_sync_rejects_an_unknown_target_or_embedder(client, monkeypatch):
    get = MagicMock()
    monkeypatch.setattr(indexing, "get_embedder", get)
    assert client.post("/knowledge/sync", params={"target": "nope"}).status_code == 422
    assert client.post("/knowledge/sync", params={"embedder": "nope"}).status_code == 422
    get.assert_not_called()
    indexing.indexer.index_github_docs.assert_not_awaited()


def test_sync_reports_an_embedder_that_cannot_start(client, monkeypatch):
    monkeypatch.setattr(indexing, "get_embedder", MagicMock(side_effect=EmbeddingError("needs AI_GATEWAY_API_KEY")))
    response = client.post("/knowledge/sync", params={"embedder": "gateway"})
    assert response.status_code == 400
    assert "AI_GATEWAY_API_KEY" in response.text
    indexing.indexer.index_github_docs.assert_not_awaited()


def test_sync_strapi_queues_the_strapi_sync_only(client, monkeypatch):
    run = AsyncMock()
    monkeypatch.setattr(indexing, "index_strapi", run)
    response = client.post("/knowledge/sync", params={"target": "strapi", "force": "true"})
    assert response.status_code == 200
    run.assert_awaited_once_with(force=True, embedder=None)
    indexing.indexer.index_github_docs.assert_not_awaited()


def test_sync_all_queues_docs_and_strapi_with_the_named_embedder(client, monkeypatch):
    fake = object()
    monkeypatch.setattr(indexing, "get_embedder", MagicMock(return_value=fake))
    run = AsyncMock()
    monkeypatch.setattr(indexing, "index_strapi", run)
    assert client.post("/knowledge/sync", params={"embedder": "gateway"}).status_code == 200
    indexing.indexer.index_github_docs.assert_awaited_once_with(force=False, embedder=fake)
    run.assert_awaited_once_with(force=False, embedder=fake)


def test_sync_docs_does_not_run_the_strapi_sync(client, monkeypatch):
    run = AsyncMock()
    monkeypatch.setattr(indexing, "index_strapi", run)
    assert client.post("/knowledge/sync", params={"target": "docs"}).status_code == 200
    run.assert_not_awaited()
