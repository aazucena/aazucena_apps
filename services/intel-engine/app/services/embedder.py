"""One interface for embedding text, whichever provider serves it.

`EMBEDDER=voyage` (default) calls Voyage directly. `EMBEDDER=gateway` calls the
Vercel AI Gateway's OpenAI-compatible /embeddings endpoint. The knowledge table
holds `vector(1024)`, so a model of another width is refused, never migrated.
"""

import os
from typing import Protocol

import httpx


class EmbeddingError(Exception):
    """An embedding request failed or returned something unusable."""


EMBEDDING_DIMENSIONS: dict[str, int] = {
    "voyage-3": 1024,
    "alibaba/qwen3-embedding-0.6b": 1024,
    "alibaba/qwen3-embedding-4b": 2560,
    "alibaba/qwen3-embedding-8b": 4096,
}
VECTOR_COLUMN_DIMENSIONS = 1024

GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1"
DEFAULT_GATEWAY_MODEL = "alibaba/qwen3-embedding-0.6b"
QWEN_QUERY_PREFIX = (
    "Instruct: Given a question, retrieve documentation or portfolio passages "
    "that answer it\nQuery: "
)


class Embedder(Protocol):
    model_id: str
    dimensions: int

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


class VoyageEmbedder:
    def __init__(self, model: str = "voyage-3"):
        import voyageai

        self.model_id = model
        self.dimensions = EMBEDDING_DIMENSIONS[model]
        self._client = voyageai.Client()  # reads VOYAGE_API_KEY from env

    def _embed(self, texts: list[str], input_type: str) -> list[list[float]]:
        return self._client.embed(texts, model=self.model_id, input_type=input_type).embeddings

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self._embed(texts, "document") if texts else []

    def embed_query(self, text: str) -> list[float]:
        return self._embed([text], "query")[0]


class GatewayEmbedder:
    def __init__(
        self,
        model: str,
        api_key: str,
        base_url: str = GATEWAY_BASE_URL,
        http: httpx.Client | None = None,
        batch_size: int = 64,
    ):
        self.model_id = model
        self.dimensions = EMBEDDING_DIMENSIONS[model]
        self._api_key = api_key
        self._url = f"{base_url.rstrip('/')}/embeddings"
        self._http = http or httpx.Client(timeout=60)
        self._batch_size = batch_size

    def _embed_batch(self, texts: list[str]) -> list[list[float]]:
        response = self._http.post(
            self._url,
            json={"model": self.model_id, "input": texts},
            headers={"Authorization": f"Bearer {self._api_key}"},
        )
        if not response.is_success:
            raise EmbeddingError(
                f"{self.model_id}: gateway returned HTTP {response.status_code}: "
                f"{response.text[:200]}"
            )
        data = sorted(response.json().get("data", []), key=lambda item: item["index"])
        if len(data) != len(texts):
            raise EmbeddingError(
                f"{self.model_id}: sent {len(texts)} texts, got {len(data)} vectors"
            )
        vectors = [item["embedding"] for item in data]
        for vector in vectors:
            if len(vector) != self.dimensions:
                raise EmbeddingError(
                    f"{self.model_id}: expected {self.dimensions}-wide vectors, "
                    f"got {len(vector)}"
                )
        return vectors

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            vectors.extend(self._embed_batch(texts[start : start + self._batch_size]))
        return vectors

    def embed_query(self, text: str) -> list[float]:
        if "qwen3-embedding" in self.model_id:
            text = QWEN_QUERY_PREFIX + text
        return self._embed_batch([text])[0]


def get_embedder(name: str | None = None) -> Embedder:
    name = (name or os.getenv("EMBEDDER") or "voyage").lower()
    if name == "voyage":
        model = "voyage-3"
    elif name == "gateway":
        model = os.getenv("EMBEDDING_MODEL") or DEFAULT_GATEWAY_MODEL
    else:
        raise EmbeddingError(f"Unknown EMBEDDER '{name}'; expected one of: voyage, gateway")

    if model not in EMBEDDING_DIMENSIONS:
        raise EmbeddingError(
            f"Unknown embedding model '{model}'; known: {', '.join(EMBEDDING_DIMENSIONS)}"
        )
    width = EMBEDDING_DIMENSIONS[model]
    if width != VECTOR_COLUMN_DIMENSIONS:
        raise EmbeddingError(
            f"{model} produces {width}-wide vectors but the column holds "
            f"{VECTOR_COLUMN_DIMENSIONS}; it needs a vector column migration"
        )

    if name == "voyage":
        return VoyageEmbedder(model)
    api_key = os.getenv("AI_GATEWAY_API_KEY")
    if not api_key:
        raise EmbeddingError("EMBEDDER=gateway needs AI_GATEWAY_API_KEY")
    return GatewayEmbedder(model, api_key)
