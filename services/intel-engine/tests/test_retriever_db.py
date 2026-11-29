import pytest

from app.core.database import AsyncSessionLocal
from app.services.indexer import write_source
from app.services.retriever import KnowledgeRetriever

pytestmark = pytest.mark.db

TEXT = "# Guide\n\n" + ("A sentence about retrieval. " * 120)


class FakeEmbedder:
    dimensions = 1024

    def __init__(self, model_id: str):
        self.model_id = model_id

    def embed_documents(self, texts):
        return [[1.0] + [0.0] * 1023 for _ in texts]

    def embed_query(self, text):
        return [1.0] + [0.0] * 1023


async def _index(embedder, source="docs/a.md", *, type="docs", visibility="public", title="Guide"):
    async with AsyncSessionLocal() as session:
        await write_source(
            session,
            source=source,
            type=type,
            title=title,
            url=f"https://example.test/{source}",
            visibility=visibility,
            text=TEXT,
            content_hash=f"{source}-{embedder.model_id}",
            metadata={},
            embedder=embedder,
        )


async def _search(embedder, **kwargs):
    return await KnowledgeRetriever().find_relevant_docs("retrieval", top_k=50, embedder=embedder, **kwargs)


async def test_search_returns_only_the_current_models_rows(db):
    voyage, qwen = FakeEmbedder("voyage-3"), FakeEmbedder("alibaba/qwen3-embedding-0.6b")
    await _index(voyage, "docs/voyage.md")
    await _index(qwen, "docs/qwen.md")
    results = await _search(voyage)
    assert results
    assert {r["source"] for r in results} == {"docs/voyage.md"}


async def test_search_with_no_rows_for_the_model_is_empty(db):
    await _index(FakeEmbedder("voyage-3"))
    assert await _search(FakeEmbedder("alibaba/qwen3-embedding-0.6b")) == []


async def test_rin_search_hides_internal_rows(db):
    embedder = FakeEmbedder("voyage-3")
    await _index(embedder, "docs/incidents/x.md", visibility="internal")
    await _index(embedder, "docs/public.md")
    assert {r["source"] for r in await _search(embedder)} == {"docs/public.md"}
    both = await _search(embedder, include_internal=True)
    assert {r["source"] for r in both} == {"docs/public.md", "docs/incidents/x.md"}


async def test_results_carry_title_url_and_type(db):
    embedder = FakeEmbedder("voyage-3")
    await _index(embedder, title="Retrieval Guide")
    result = (await _search(embedder))[0]
    assert set(result) >= {"content", "source", "title", "url", "type", "distance"}
    assert result["title"] == "Retrieval Guide"
    assert result["url"] == "https://example.test/docs/a.md"
    assert result["type"] == "docs"


async def test_source_type_filter(db):
    embedder = FakeEmbedder("voyage-3")
    await _index(embedder, "docs/a.md", type="docs")
    await _index(embedder, "strapi/p", type="strapi")
    assert {r["type"] for r in await _search(embedder, source_type="strapi")} == {"strapi"}
    assert {r["type"] for r in await _search(embedder)} == {"docs", "strapi"}


class FixedEmbedder(FakeEmbedder):
    """Every document gets `vector`; the query is always the first axis."""

    def __init__(self, vector):
        super().__init__("voyage-3")
        self.vector = vector

    def embed_documents(self, texts):
        return [self.vector for _ in texts]


async def _old_and_fresh(db):
    """docs/old.md matches the query exactly but is 60 days old; docs/fresh.md is a little less similar."""
    from sqlalchemy import text

    await _index(FixedEmbedder([1.0] + [0.0] * 1023), "docs/old.md")
    await _index(FixedEmbedder([1.0, 0.2] + [0.0] * 1022), "docs/fresh.md")
    async with db.begin() as conn:
        await conn.execute(text(
            "UPDATE knowledge_items SET updated_at = NOW() - INTERVAL '60 days' WHERE source = 'docs/old.md'"
        ))


async def test_recency_boost_ranks_a_fresh_row_first_by_default(db):
    await _old_and_fresh(db)
    results = await _search(FakeEmbedder("voyage-3"))
    assert results[0]["source"] == "docs/fresh.md"


async def test_without_recency_boost_the_more_similar_row_ranks_first(db):
    await _old_and_fresh(db)
    results = await _search(FakeEmbedder("voyage-3"), recency_boost=False)
    assert results[0]["source"] == "docs/old.md"
    assert results[0]["distance"] < results[-1]["distance"]
