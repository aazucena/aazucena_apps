import hashlib

import pytest
from sqlalchemy import text

from app.core.database import AsyncSessionLocal
from app.services.embedder import EmbeddingError
from app.services.indexer import KnowledgeIndexer, is_current, write_source

pytestmark = pytest.mark.db

LONG_TEXT = "# Guide\n\n" + ("A sentence about retrieval. " * 120)


class FakeEmbedder:
    def __init__(self, model_id: str, dimensions: int = 1024, fail: bool = False):
        self.model_id = model_id
        self.dimensions = dimensions
        self.fail = fail

    def embed_documents(self, texts):
        if self.fail:
            raise EmbeddingError("boom")
        return [[float(len(t) % 7 + 1)] + [0.0] * (self.dimensions - 1) for t in texts]

    def embed_query(self, text):
        return self.embed_documents([text])[0]


def _hash(text_: str) -> str:
    return hashlib.md5(text_.encode()).hexdigest()


async def _write(session, embedder, text_=LONG_TEXT, source="docs/a.md", **overrides):
    kwargs = dict(
        source=source,
        type="docs",
        title="Guide",
        url="https://github.com/o/r/blob/main/docs/a.md",
        visibility="public",
        text=text_,
        content_hash=_hash(text_),
        metadata={"origin": "test"},
        embedder=embedder,
    )
    kwargs.update(overrides)
    return await write_source(session, **kwargs)


async def _rows(db, where="TRUE"):
    async with db.connect() as conn:
        result = await conn.execute(
            text(
                "SELECT source, title, url, visibility, embedding_model, type, metadata, slug "
                f"FROM knowledge_items WHERE {where} ORDER BY id"
            )
        )
        return result.mappings().all()


async def test_write_source_tags_model_visibility_url_and_title(db):
    async with AsyncSessionLocal() as session:
        count = await _write(session, FakeEmbedder("voyage-3"))
    rows = await _rows(db)
    assert count == len(rows) > 1
    assert {r["title"] for r in rows} == {"Guide"}
    assert {r["embedding_model"] for r in rows} == {"voyage-3"}
    assert {r["visibility"] for r in rows} == {"public"}
    assert {r["url"] for r in rows} == {"https://github.com/o/r/blob/main/docs/a.md"}
    assert {r["type"] for r in rows} == {"docs"}
    assert [r["metadata"]["chunk"] for r in rows] == list(range(len(rows)))
    assert all(r["metadata"]["origin"] == "test" for r in rows)
    assert len({r["slug"] for r in rows}) == len(rows)


async def test_rewrite_replaces_only_the_same_models_rows(db):
    voyage, gateway = FakeEmbedder("voyage-3"), FakeEmbedder("alibaba/qwen3-embedding-0.6b")
    async with AsyncSessionLocal() as session:
        await _write(session, voyage)
        await _write(session, gateway)
        await _write(session, gateway, text_="# Guide\n\nshort", content_hash=_hash(LONG_TEXT))
    voyage_rows = await _rows(db, "embedding_model = 'voyage-3'")
    gateway_rows = await _rows(db, "embedding_model = 'alibaba/qwen3-embedding-0.6b'")
    assert len(voyage_rows) > 1
    assert len(gateway_rows) == 1


async def test_is_current_is_false_for_another_model(db):
    async with AsyncSessionLocal() as session:
        await _write(session, FakeEmbedder("voyage-3"))
        kwargs = dict(source="docs/a.md", content_hash=_hash(LONG_TEXT))
        assert await is_current(session, model_id="voyage-3", **kwargs)
        assert not await is_current(session, model_id="alibaba/qwen3-embedding-0.6b", **kwargs)
        assert not await is_current(session, model_id="voyage-3", source="docs/a.md", content_hash="x")


async def test_failed_embedding_keeps_the_old_rows(db):
    async with AsyncSessionLocal() as session:
        await _write(session, FakeEmbedder("voyage-3"))
    before = await _rows(db)
    async with AsyncSessionLocal() as session:
        with pytest.raises(EmbeddingError):
            await _write(session, FakeEmbedder("voyage-3", fail=True), text_="# Guide\n\nchanged")
    after = await _rows(db)
    assert [r["slug"] for r in after] == [r["slug"] for r in before]


async def test_backfill_tags_existing_rows_without_reembedding(db, monkeypatch):
    monkeypatch.setenv("GITHUB_REPO", "o/r")
    async with db.begin() as conn:
        for source, slug in [("docs/CONTEXT.md", "legacy-1"), ("docs/incidents/x/README.md", "legacy-2")]:
            await conn.execute(
                text(
                    "INSERT INTO knowledge_items (title, slug, content, source, type, embedding) "
                    "VALUES ('t', :slug, 'c', :source, 'docs', :vec)"
                ),
                {"slug": slug, "source": source, "vec": "[" + ",".join(["0.5"] * 1024) + "]"},
            )
    await KnowledgeIndexer().init_vector_store()
    rows = {r["source"]: r for r in await _rows(db)}
    public, internal = rows["docs/CONTEXT.md"], rows["docs/incidents/x/README.md"]
    assert public["embedding_model"] == internal["embedding_model"] == "voyage-3"
    assert public["visibility"] == "public"
    assert internal["visibility"] == "internal"
    assert public["url"] == "https://github.com/o/r/blob/main/docs/CONTEXT.md"


async def test_content_change_drops_other_models_stale_rows(db):
    voyage, gateway = FakeEmbedder("voyage-3"), FakeEmbedder("alibaba/qwen3-embedding-0.6b")
    async with AsyncSessionLocal() as session:
        await _write(session, voyage)
        await _write(session, gateway)  # same content: voyage rows stay
    assert await _rows(db, "embedding_model = 'voyage-3'")
    async with AsyncSessionLocal() as session:
        await _write(session, gateway, text_="# Guide\n\nnew content")
    assert not await _rows(db, "embedding_model = 'voyage-3'")
    assert len(await _rows(db, "embedding_model = 'alibaba/qwen3-embedding-0.6b'")) == 1


class ShortEmbedder(FakeEmbedder):
    def embed_documents(self, texts):
        return super().embed_documents(texts)[:-1]


@pytest.mark.parametrize("embedder", [ShortEmbedder("voyage-3"), FakeEmbedder("voyage-3", dimensions=768)])
async def test_malformed_embedding_reply_keeps_the_old_rows(db, embedder):
    async with AsyncSessionLocal() as session:
        await _write(session, FakeEmbedder("voyage-3"))
    before = await _rows(db)
    async with AsyncSessionLocal() as session:
        with pytest.raises(EmbeddingError):
            await _write(session, embedder, text_=LONG_TEXT + " more")
    assert [r["slug"] for r in await _rows(db)] == [r["slug"] for r in before]


async def test_backfill_skips_rows_without_a_vector(db):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO knowledge_items (title, slug, content, source, type) "
            "VALUES ('t', 'novec', 'c', 'cms/x', 'project')"
        ))
        await conn.execute(
            text("INSERT INTO knowledge_items (title, slug, content, source, type, embedding) "
                 "VALUES ('t', 'withvec', 'c', 'cms/y', 'project', :v)"),
            {"v": "[" + ",".join(["0.5"] * 1024) + "]"},
        )
    await KnowledgeIndexer().init_vector_store()
    models = {r["slug"]: r["embedding_model"] for r in await _rows(db)}
    assert models == {"novec": None, "withvec": "voyage-3"}


async def test_a_long_title_is_cut_to_the_strapi_column_width(db):
    """Strapi creates knowledge_items with varchar(255) title and source columns."""
    async with AsyncSessionLocal() as session:
        await _write(session, FakeEmbedder("voyage-3"), title="T" * 300)
    rows = await _rows(db)
    assert rows
    assert {len(row["title"]) for row in rows} == {255}
    assert all(len(row["slug"]) <= 255 for row in rows)


async def test_a_source_too_long_for_the_column_is_refused_before_embedding(db):
    class Recording(FakeEmbedder):
        calls = 0

        def embed_documents(self, texts):
            Recording.calls += 1
            return super().embed_documents(texts)

    async with AsyncSessionLocal() as session:
        with pytest.raises(ValueError, match="255"):
            await _write(session, Recording("voyage-3"), source="docs/" + "a" * 300 + ".md")
    assert Recording.calls == 0
    assert await _rows(db) == []


async def test_boot_recomputes_docs_visibility_when_the_rule_changes(db):
    """Rows indexed under an older rule must not stay public: init fixes the label without re-embedding."""
    embedder = FakeEmbedder("voyage-3")
    async with AsyncSessionLocal() as session:
        await _write(session, embedder, source="docs/SECURITY_CHECKLIST.md", visibility="public")
        await _write(session, embedder, source="docs/CONTEXT.md", visibility="public")
        await _write(session, embedder, source="strapi:project:security", type="strapi", visibility="public")

    await KnowledgeIndexer().init_vector_store()
    rows = await _rows(db)
    visibility = {row["source"]: row["visibility"] for row in rows}
    assert visibility == {
        "docs/SECURITY_CHECKLIST.md": "internal",
        "docs/CONTEXT.md": "public",
        "strapi:project:security": "public",
    }

    async with db.connect() as conn:
        before = (await conn.execute(text("SELECT id, updated_at, embedding::text FROM knowledge_items ORDER BY id"))).all()
    await KnowledgeIndexer().init_vector_store()
    async with db.connect() as conn:
        after = (await conn.execute(text("SELECT id, updated_at, embedding::text FROM knowledge_items ORDER BY id"))).all()
    assert after == before
    assert {row["source"]: row["visibility"] for row in await _rows(db)} == visibility
