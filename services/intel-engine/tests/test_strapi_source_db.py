import pytest
from sqlalchemy import text

from app.services import strapi_source
from app.services.strapi_source import StrapiSyncError, index_strapi

pytestmark = pytest.mark.db

BODY = "Some public words about the thing. " * 5


class FakeEmbedder:
    model_id = "fake-model"

    def embed_documents(self, texts):
        return [[1.0] + [0.0] * 1023 for _ in texts]

    def embed_query(self, text):
        return self.embed_documents([text])[0]


def entry(source_type, key, body=BODY, title=None):
    return {
        "source_type": source_type,
        "key": key,
        "document_id": f"doc-{key}",
        "title": title or key.title(),
        "url": f"/{source_type}/{key}",
        "text": body,
        "updated_at": "2026-11-01T00:00:00Z",
    }


@pytest.fixture
def export(monkeypatch):
    """Patch the fetch; set `export.entries` (a list) or `export.error`."""

    class State:
        entries: list = []
        error: Exception | None = None

    state = State()

    async def fake_fetch(base_url, api_key, http):
        if state.error:
            raise state.error
        return state.entries

    monkeypatch.setattr(strapi_source, "fetch_export", fake_fetch)
    monkeypatch.setenv("PORTFOLIO_URL", "https://site.test")
    monkeypatch.setenv("INTEL_ENGINE_API_KEY", "secret")
    return state


async def _rows(db):
    async with db.connect() as conn:
        result = await conn.execute(
            text("SELECT source, title, url, visibility, type, metadata FROM knowledge_items ORDER BY id")
        )
        return result.mappings().all()


async def _sources(db):
    return {r["source"] for r in await _rows(db)}


async def test_entries_become_public_rows_with_title_and_url(db, export):
    export.entries = [entry("project", "alpha", title="Alpha")]
    result = await index_strapi(embedder=FakeEmbedder())
    assert result == {"indexed": 1, "skipped": 0, "removed": 0, "kept_types": 0}
    (row,) = await _rows(db)
    assert row["source"] == "strapi:project:alpha"
    assert (row["title"], row["url"]) == ("Alpha", "/project/alpha")
    assert (row["visibility"], row["type"]) == ("public", "strapi")
    assert row["metadata"]["source_type"] == "project"
    assert row["metadata"]["document_id"] == "doc-alpha"
    assert row["metadata"]["updated_at"] == "2026-11-01T00:00:00Z"


async def test_unchanged_entries_are_skipped(db, export):
    export.entries = [entry("project", "alpha"), entry("post", "beta")]
    await index_strapi(embedder=FakeEmbedder())
    second = await index_strapi(embedder=FakeEmbedder())
    assert second == {"indexed": 0, "skipped": 2, "removed": 0, "kept_types": 0}
    export.entries = [entry("project", "alpha", body=BODY + "changed"), entry("post", "beta")]
    third = await index_strapi(embedder=FakeEmbedder())
    assert (third["indexed"], third["skipped"]) == (1, 1)
    forced = await index_strapi(force=True, embedder=FakeEmbedder())
    assert forced["indexed"] == 2


async def test_an_entry_hidden_since_the_last_sync_is_removed(db, export):
    export.entries = [entry("project", "alpha"), entry("project", "gone"), entry("post", "beta")]
    await index_strapi(embedder=FakeEmbedder())
    export.entries = [entry("project", "alpha"), entry("post", "beta")]
    result = await index_strapi(embedder=FakeEmbedder())
    assert result["removed"] == 1
    assert await _sources(db) == {"strapi:project:alpha", "strapi:post:beta"}


async def test_removal_leaves_docs_rows_alone(db, export):
    async with db.begin() as conn:
        await conn.execute(text(
            "INSERT INTO knowledge_items (title, slug, content, source, type, visibility) "
            "VALUES ('Doc', 'doc-1', 'c', 'docs/a.md', 'docs', 'public')"
        ))
    export.entries = [entry("project", "alpha")]
    await index_strapi(embedder=FakeEmbedder())
    assert "docs/a.md" in await _sources(db)


async def test_a_failed_fetch_deletes_nothing(db, export):
    export.entries = [entry("project", "alpha"), entry("post", "beta")]
    await index_strapi(embedder=FakeEmbedder())
    export.error = StrapiSyncError("401")
    with pytest.raises(StrapiSyncError):
        await index_strapi(embedder=FakeEmbedder())
    assert await _sources(db) == {"strapi:project:alpha", "strapi:post:beta"}


async def test_a_type_that_comes_back_empty_keeps_its_rows(db, export):
    export.entries = [entry("project", "alpha"), entry("post", "beta")]
    await index_strapi(embedder=FakeEmbedder())
    export.entries = [entry("project", "alpha")]  # posts came back empty
    result = await index_strapi(embedder=FakeEmbedder())
    assert result["kept_types"] == 1
    assert result["removed"] == 0
    assert await _sources(db) == {"strapi:project:alpha", "strapi:post:beta"}


async def test_a_cms_outage_export_keeps_projects_posts_and_experiences(db, export):
    """During a CMS outage the export is a 200 holding only the default services and about."""
    export.entries = [
        entry("project", "alpha"),
        entry("project", "alpha-2"),
        entry("post", "beta"),
        entry("experience", "job"),
        entry("service", "old-service"),
        entry("about", "about"),
    ]
    await index_strapi(embedder=FakeEmbedder())
    export.entries = [entry("service", "default-service"), entry("about", "about")]
    result = await index_strapi(embedder=FakeEmbedder())
    assert result["kept_types"] == 3  # project, post, experience
    assert result["removed"] == 1  # only the stale service, a type that came back
    assert await _sources(db) == {
        "strapi:project:alpha",
        "strapi:project:alpha-2",
        "strapi:post:beta",
        "strapi:experience:job",
        "strapi:service:default-service",
        "strapi:about:about",
    }


async def test_a_missing_portfolio_url_fails_before_touching_the_table(db, export, monkeypatch):
    export.entries = [entry("project", "alpha")]
    await index_strapi(embedder=FakeEmbedder())
    monkeypatch.delenv("PORTFOLIO_URL")
    with pytest.raises(StrapiSyncError):
        await index_strapi(embedder=FakeEmbedder())
    assert await _sources(db) == {"strapi:project:alpha"}
