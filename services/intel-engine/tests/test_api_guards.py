"""Guards on the model routes: the API key and the input length.

Every route that reaches a model or the embedder is exercised through the real
api_router, with the brain and retriever replaced so nothing leaves the process.
"""
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import brain as brain_api
from app.api import deps, indexing
from app.api.router import api_router

KEY = "test-engine-key"

MODEL_ROUTES = [
    ("/brain/think", {"query": "hello"}),
    ("/brain/summarize", {"text": "hello"}),
    ("/knowledge/search", {"query": "hello"}),
]


async def _no_events(*_args, **_kwargs):
    return
    yield  # pragma: no cover - makes this an async generator


@pytest.fixture
def models(monkeypatch):
    """Patched model entry points; tests assert on whether they were reached."""
    fake_brain = MagicMock(
        summarize=AsyncMock(return_value="A title"),
        process_query=MagicMock(side_effect=_no_events),
    )
    fake_retriever = MagicMock(find_relevant_docs=AsyncMock(return_value=[]))
    monkeypatch.setattr(brain_api, "brain", fake_brain)
    monkeypatch.setattr(indexing, "retriever", fake_retriever)
    monkeypatch.setattr(deps, "_CONFIGURED_KEY", KEY)
    return fake_brain, fake_retriever


@pytest.fixture
def client(models):
    app = FastAPI()
    app.include_router(api_router)
    return TestClient(app)


def _model_calls(models) -> int:
    fake_brain, fake_retriever = models
    return (
        fake_brain.summarize.await_count
        + fake_brain.process_query.call_count
        + fake_retriever.find_relevant_docs.await_count
    )


@pytest.mark.parametrize("path,body", MODEL_ROUTES)
def test_model_routes_refuse_a_missing_key(client, models, path, body):
    response = client.post(path, json=body)
    assert response.status_code in (401, 403)
    assert _model_calls(models) == 0


@pytest.mark.parametrize("path,body", MODEL_ROUTES)
def test_model_routes_refuse_a_wrong_key(client, models, path, body):
    response = client.post(path, json=body, headers={"X-API-Key": "not-the-key"})
    assert response.status_code in (401, 403)
    assert _model_calls(models) == 0


@pytest.mark.parametrize("path,body", MODEL_ROUTES)
def test_model_routes_accept_the_right_key(client, models, path, body):
    response = client.post(path, json=body, headers={"X-API-Key": KEY})
    assert response.status_code == 200
    assert _model_calls(models) == 1


# --- Input length ---

LIMIT = 8_000
AUTH = {"X-API-Key": KEY}


def test_query_over_the_limit_is_refused(client, models):
    for path in ("/brain/think", "/knowledge/search"):
        response = client.post(path, json={"query": "a" * (LIMIT + 1)}, headers=AUTH)
        assert response.status_code == 422, path
    assert _model_calls(models) == 0

    for path in ("/brain/think", "/knowledge/search"):
        response = client.post(path, json={"query": "a" * LIMIT}, headers=AUTH)
        assert response.status_code == 200, path
    assert _model_calls(models) == 2


def test_summarize_text_over_the_limit_is_refused(client, models):
    response = client.post("/brain/summarize", json={"text": "a" * (LIMIT + 1)}, headers=AUTH)
    assert response.status_code == 422
    assert _model_calls(models) == 0

    response = client.post("/brain/summarize", json={"text": "a" * LIMIT}, headers=AUTH)
    assert response.status_code == 200
    assert _model_calls(models) == 1


def test_summarize_scope_over_200_is_refused(client, models):
    response = client.post(
        "/brain/summarize", json={"text": "x", "scope": "s" * 201}, headers=AUTH
    )
    assert response.status_code == 422
    assert _model_calls(models) == 0


def test_limit_matches_the_portfolio():
    from pathlib import Path
    import re

    from app.api.schemas import MAX_QUERY_CHARS

    ts = Path(__file__).resolve().parents[3] / "apps/portfolio/src/lib/utils/chat/limits.ts"
    match = re.search(r"MAX_MESSAGE_CHARS\s*=\s*([\d_]+)", ts.read_text())
    assert match, "MAX_MESSAGE_CHARS not found in the portfolio limits"
    assert int(match.group(1).replace("_", "")) == MAX_QUERY_CHARS
