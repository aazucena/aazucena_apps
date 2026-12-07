"""Offline retrieval check: the real retriever and pgvector, frozen vectors, no network.

The harness tests use a synthetic three-source fixture and always run (with a database).
The golden test replays the owner-built tests/fixtures/retrieval_vectors.json.
"""
import pytest

from app.core.database import AsyncSessionLocal
from app.services.indexer import write_source
from app.services.retrieval_gate import Question, score
from app.services.retriever import KnowledgeRetriever
from tests.retrieval_replay import (
    FIXTURE_PATH,
    docs_questions,
    ReplayEmbedder,
    encode_vector,
    load_fixture,
    query_key,
    seed,
    sha256,
    twin_source,
    unit_vector,
)

pytestmark = pytest.mark.db

TEXTS = {
    "docs/a.md": "Alpha explains how migrations are applied.",
    "docs/b.md": "Bravo explains why the service was removed.",
    "docs/c.md": "Charlie explains nothing anyone asked about.",
}
QUESTIONS = {"qa": "How are migrations applied?", "qb": "Why was it removed?"}


def synthetic_fixture() -> dict:
    sources = [
        {"source": s, "type": "docs", "title": s, "url": None, "visibility": "public", "text": t}
        for s, t in TEXTS.items()
    ]
    return {
        "model_id": "replay-model",
        "dimensions": 1024,
        "built_at": "2026-12-07",
        "baseline": {"hit_at_5": 1.0, "mrr": 1.0},
        "sources": sources,
        "vectors": {sha256(t): encode_vector(unit_vector(i)) for i, t in enumerate(TEXTS.values())},
        "queries": {
            query_key(QUESTIONS["qa"]): encode_vector(unit_vector(0)),
            query_key(QUESTIONS["qb"]): encode_vector(unit_vector(1)),
        },
    }


async def _search(embedder, text, **kwargs):
    rows = await KnowledgeRetriever().find_relevant_docs(
        text, top_k=5, embedder=embedder, recency_boost=False, **kwargs
    )
    return [r["source"] for r in rows]


async def test_replay_retrieval_finds_the_expected_source(db):
    fixture = synthetic_fixture()
    embedder = ReplayEmbedder(fixture)
    await seed(fixture, embedder)
    questions = [
        Question("qa", QUESTIONS["qa"], ("docs/a.md",), False),
        Question("qb", QUESTIONS["qb"], ("docs/b.md",), False),
    ]
    ranked = {q.id: await _search(embedder, q.question) for q in questions}
    assert ranked["qa"][0] == "docs/a.md"
    assert ranked["qb"][0] == "docs/b.md"
    result = score(ranked, questions)
    assert result.hit_at_5 == 1.0
    assert result.mrr == 1.0


async def test_internal_twin_never_returns(db):
    fixture = synthetic_fixture()
    embedder = ReplayEmbedder(fixture)
    twin = {**fixture["sources"][0], "source": "internal/a.md", "visibility": "internal"}
    await seed(fixture, embedder)
    await seed(fixture, embedder, sources=[twin])
    assert "internal/a.md" not in await _search(embedder, QUESTIONS["qa"])


async def test_other_model_twin_never_returns(db):
    fixture = synthetic_fixture()
    embedder = ReplayEmbedder(fixture)
    other = ReplayEmbedder(fixture, model_id="other-model")
    twin = {**fixture["sources"][0], "source": "other-model/a.md"}
    await seed(fixture, embedder)
    await seed(fixture, other, sources=[twin])
    assert "other-model/a.md" not in await _search(embedder, QUESTIONS["qa"])


def test_missing_chunk_names_the_rebuild_script():
    with pytest.raises(KeyError, match="build_retrieval_vectors.py"):
        ReplayEmbedder(synthetic_fixture()).embed_documents(["unknown"])


async def test_golden_recall_meets_the_baseline(db):
    if not FIXTURE_PATH.exists():
        pytest.skip(
            "retrieval_vectors.json not built yet: owner runs scripts/build_retrieval_vectors.py --confirm-live"
        )
    fixture = load_fixture(FIXTURE_PATH)
    embedder = ReplayEmbedder(fixture)
    other = ReplayEmbedder(fixture, model_id="other-model")
    await seed(fixture, embedder)
    questions = docs_questions()
    expected = {s for q in questions for s in q.expected}
    for src in fixture["sources"]:
        if src["source"] in expected:
            internal = {**src, "source": twin_source("internal", src["source"]), "visibility": "internal"}
            foreign = {**src, "source": twin_source("other-model", src["source"])}
            await seed(fixture, embedder, sources=[internal])
            await seed(fixture, other, sources=[foreign])

    ranked, rows_seen = {}, []
    for q in questions:
        rows = await KnowledgeRetriever().find_relevant_docs(
            q.question, top_k=5, embedder=embedder, recency_boost=False
        )
        rows_seen.extend(rows)
        ranked[q.id] = [r["source"] for r in rows]
    result = score(ranked, questions)
    assert result.hit_at_5 >= fixture["baseline"]["hit_at_5"]
    assert result.mrr >= fixture["baseline"]["mrr"]
    assert all(not r["source"].startswith(("internal/", "other-model/")) for r in rows_seen)

