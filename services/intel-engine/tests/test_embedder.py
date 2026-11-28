import sys
import types

import httpx
import pytest

from app.services import embedder as emb
from app.services.embedder import (
    EmbeddingError,
    GatewayEmbedder,
    VoyageEmbedder,
    get_embedder,
)
from tests.conftest import ENGINE_DIR


def make_gateway(handler, model="alibaba/qwen3-embedding-0.6b", **kwargs):
    http = httpx.Client(transport=httpx.MockTransport(handler))
    return GatewayEmbedder(model, "gw-key", http=http, **kwargs)


def echo_handler(requests, width=1024, shuffle=True):
    def handler(request: httpx.Request) -> httpx.Response:
        import json

        body = json.loads(request.content)
        requests.append((request, body))
        items = [
            {"index": i, "embedding": [float(len(t))] + [0.0] * (width - 1)}
            for i, t in enumerate(body["input"])
        ]
        if shuffle:
            items.reverse()
        return httpx.Response(200, json={"data": items})

    return handler


def test_gateway_posts_batches_and_orders_by_index():
    requests = []
    e = make_gateway(echo_handler(requests), batch_size=64)
    texts = ["x" * (i + 1) for i in range(130)]
    vectors = e.embed_documents(texts)
    assert len(requests) == 3
    assert [len(b["input"]) for _, b in requests] == [64, 64, 2]
    assert [v[0] for v in vectors] == [float(i + 1) for i in range(130)]


def test_gateway_sends_the_bearer_key_and_model():
    requests = []
    make_gateway(echo_handler(requests)).embed_documents(["a"])
    request, body = requests[0]
    assert request.headers["authorization"] == "Bearer gw-key"
    assert str(request.url) == "https://ai-gateway.vercel.sh/v1/embeddings"
    assert body["model"] == "alibaba/qwen3-embedding-0.6b"


def test_gateway_prefixes_qwen_queries_only():
    requests = []
    e = make_gateway(echo_handler(requests))
    e.embed_query("what is rin")
    e.embed_documents(["what is rin"])
    assert requests[0][1]["input"][0].startswith("Instruct: ")
    assert requests[0][1]["input"][0].endswith("\nQuery: what is rin")
    assert requests[1][1]["input"] == ["what is rin"]


def test_gateway_error_status_raises():
    e = make_gateway(lambda r: httpx.Response(401, text="bad key"))
    with pytest.raises(EmbeddingError, match="401"):
        e.embed_documents(["a"])


def test_gateway_wrong_count_raises():
    def handler(request):
        return httpx.Response(200, json={"data": [{"index": 0, "embedding": [0.0] * 1024}]})

    with pytest.raises(EmbeddingError, match="2 texts, got 1"):
        make_gateway(handler).embed_documents(["a", "b"])


def test_gateway_wrong_width_raises():
    with pytest.raises(EmbeddingError, match="1024"):
        make_gateway(echo_handler([], width=768)).embed_documents(["a"])


class FakeVoyageClient:
    calls: list = []

    def embed(self, texts, model, input_type):
        FakeVoyageClient.calls.append((list(texts), model, input_type))
        return types.SimpleNamespace(embeddings=[[0.0] * 1024 for _ in texts])


@pytest.fixture
def fake_voyage(monkeypatch):
    FakeVoyageClient.calls = []
    module = types.ModuleType("voyageai")
    module.Client = FakeVoyageClient
    monkeypatch.setitem(sys.modules, "voyageai", module)
    return FakeVoyageClient


def test_get_embedder_defaults_to_voyage(monkeypatch, fake_voyage):
    monkeypatch.delenv("EMBEDDER", raising=False)
    e = get_embedder()
    assert isinstance(e, VoyageEmbedder)
    assert e.model_id == "voyage-3"
    assert e.dimensions == 1024


def test_get_embedder_gateway_reads_model_and_key(monkeypatch):
    monkeypatch.setenv("EMBEDDER", "gateway")
    monkeypatch.setenv("AI_GATEWAY_API_KEY", "k")
    monkeypatch.delenv("EMBEDDING_MODEL", raising=False)
    e = get_embedder()
    assert isinstance(e, GatewayEmbedder)
    assert e.model_id == "alibaba/qwen3-embedding-0.6b"
    assert e._api_key == "k"


def test_get_embedder_refuses_unknown_name_and_model(monkeypatch):
    with pytest.raises(EmbeddingError, match="voyage, gateway"):
        get_embedder("openai")
    monkeypatch.setenv("AI_GATEWAY_API_KEY", "k")
    monkeypatch.setenv("EMBEDDING_MODEL", "nope/model")
    with pytest.raises(EmbeddingError, match="nope/model"):
        get_embedder("gateway")


def test_get_embedder_refuses_a_wider_model(monkeypatch):
    monkeypatch.setenv("AI_GATEWAY_API_KEY", "k")
    monkeypatch.setenv("EMBEDDING_MODEL", "alibaba/qwen3-embedding-4b")
    with pytest.raises(EmbeddingError, match="migration"):
        get_embedder("gateway")


def test_get_embedder_gateway_requires_a_key(monkeypatch):
    monkeypatch.delenv("AI_GATEWAY_API_KEY", raising=False)
    monkeypatch.delenv("EMBEDDING_MODEL", raising=False)
    with pytest.raises(EmbeddingError, match="AI_GATEWAY_API_KEY"):
        get_embedder("gateway")


def test_voyage_uses_document_and_query_input_types(fake_voyage):
    e = VoyageEmbedder()
    e.embed_documents(["a", "b"])
    e.embed_query("q")
    assert fake_voyage.calls == [
        (["a", "b"], "voyage-3", "document"),
        (["q"], "voyage-3", "query"),
    ]


def test_nothing_else_imports_voyageai():
    for path in (ENGINE_DIR / "app").rglob("*.py"):
        if path.name != "embedder.py":
            assert "voyageai" not in path.read_text(), path
