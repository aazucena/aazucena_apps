import pytest

from app.core.database import AsyncSessionLocal
from app.services.indexer import write_source

pytestmark = pytest.mark.db


class FakeEmbedder:
    dimensions = 1024
    model_id = "voyage-3"

    def embed_documents(self, texts):
        return [[1.0] + [0.0] * 1023 for _ in texts]

    def embed_query(self, text):
        return [1.0] + [0.0] * 1023


async def _index(source, *, type, title, url, visibility="public"):
    async with AsyncSessionLocal() as session:
        await write_source(
            session,
            source=source,
            type=type,
            title=title,
            url=url,
            visibility=visibility,
            text=f"# {title}\n\nDetails about {title}. " * 5,
            content_hash=source,
            metadata={},
            embedder=FakeEmbedder(),
        )


@pytest.fixture
def fake_embedder(monkeypatch):
    from app.services import retriever as retriever_module

    monkeypatch.setattr(retriever_module.retriever, "_embedder", FakeEmbedder())


async def test_librarian_reads_the_index_not_strapi_tables(db, fake_embedder, monkeypatch):
    from app.services import librarian as librarian_module

    await _index(
        "strapi:project:aurora", type="strapi", title="Aurora", url="/projects/aurora"
    )
    # Raw table reads are gone: a session opened by the librarian must not be needed.
    assert not hasattr(librarian_module, "reflected_tables")
    shade = await librarian_module.librarian.discover_knowledge("tell me about the project")
    assert "[KNOWLEDGE_SOURCE]: Aurora (/projects/aurora)" in shade
    assert "Details about Aurora" in shade


async def test_librarian_never_returns_docs_rows(db, fake_embedder):
    from app.services.librarian import librarian

    await _index("docs/guide.md", type="docs", title="Guide", url="https://example.test/guide")
    assert await librarian.discover_knowledge("tell me about the project") == ""


async def test_librarian_skips_internal_strapi_rows(db, fake_embedder):
    from app.services.librarian import librarian

    await _index(
        "strapi:project:secret", type="strapi", title="Secret", url="/x", visibility="internal"
    )
    assert await librarian.discover_knowledge("the project") == ""


async def test_librarian_returns_nothing_for_an_unrelated_query(db, fake_embedder):
    from app.services.librarian import librarian

    await _index("strapi:project:a", type="strapi", title="Aurora", url="/projects/aurora")
    assert await librarian.discover_knowledge("what is the weather") == ""
