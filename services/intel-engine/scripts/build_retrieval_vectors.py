"""Owner-run: freeze the docs corpus and its Voyage vectors for the offline retrieval test.

Embeds every public doc chunk, every committed docs question and the unanswerable
negatives (retrieval_negatives.json) with voyage-3 (this
bills), scores the result, and writes tests/fixtures/retrieval_vectors.json.

Sources come from the working tree, not GitHub: the files git tracks that match
the include and exclude globs of intel.config.json (the rules index_github_docs
applies), minus anything classify_visibility marks internal. Chunks are decided
by write_source itself: the Voyage embedder is wrapped to record each chunk it
is asked to embed. Run against a scratch database; it empties knowledge_items.

    TEST_DATABASE_URL=postgresql://... VOYAGE_API_KEY=... \\
        python scripts/build_retrieval_vectors.py --confirm-live
"""
import argparse
import asyncio
import json
import os
import subprocess
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

ENGINE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = ENGINE_DIR.parents[1]
OUTPUT = ENGINE_DIR / "tests" / "fixtures" / "retrieval_vectors.json"
MAX_BYTES = 8 * 1024 * 1024
MODEL = "voyage-3"
# The whole public corpus is ~3,850 chunks (~21 MB of vectors), over the 8 MB limit, so the
# fixture holds every expected source plus distractors until this many chunks (~6.5 MB).
MAX_CHUNKS = 1200


def discover(config: dict) -> list[str]:
    """Tracked files matching the indexer's include and exclude globs."""
    from app.services.indexer import KnowledgeIndexer

    regex = KnowledgeIndexer._glob_to_regex
    includes = [regex(p) for p in config.get("include", ["docs/**/*.md"])]
    excludes = [regex(p) for p in config.get("exclude", [])]
    tracked = subprocess.run(
        ["git", "ls-files"], cwd=REPO_ROOT, capture_output=True, text=True, check=True
    ).stdout.splitlines()
    return sorted(
        p for p in tracked
        if any(i.match(p) for i in includes) and not any(e.match(p) for e in excludes)
    )


def chunk_count(text: str) -> int:
    from app.services.indexer import _splitter

    return len([c for c in _splitter.split_text(text) if c.strip()])


def select(sources: list[dict], expected: set[str]) -> list[dict]:
    """Every expected source first (a missing one is an error), then others in path order within MAX_CHUNKS."""
    by_path = {s["source"]: s for s in sources}
    missing = sorted(expected - by_path.keys())
    if missing:
        raise SystemExit(f"expected sources not found as public docs: {', '.join(missing)}")
    chosen = [by_path[p] for p in sorted(expected)]
    budget = MAX_CHUNKS - sum(chunk_count(s["text"]) for s in chosen)
    for s in sources:
        if s["source"] in expected:
            continue
        n = chunk_count(s["text"])
        if n <= budget:
            chosen.append(s)
            budget -= n
    return sorted(chosen, key=lambda s: s["source"])


def embed_queries(voyage, questions: list[str]) -> dict[str, str]:
    """Embed each question text once, keyed by the hash the replay embedder looks up."""
    from tests.retrieval_replay import encode_vector, query_key

    return {query_key(q): encode_vector(voyage.embed_query(q)) for q in questions}


async def best_distances(search, positives: list[tuple[str, str]], negatives: list[tuple[str, str]]) -> dict:
    """Best (smallest) cosine distance per question; `search(question)` returns rows with a `distance`.

    A question with no rows records None, so the paid run still writes its fixture.
    """
    out: dict[str, dict[str, float | None]] = {"positive": {}, "negative": {}}
    for kind, pairs in (("positive", positives), ("negative", negatives)):
        for qid, question in pairs:
            rows = await search(question)
            out[kind][qid] = min((r["distance"] for r in rows), default=None)
    return out


async def _build() -> dict:
    from sqlalchemy import text as sql

    from app.core.database import engine
    from app.services.embedder import VoyageEmbedder
    from app.services.indexer import KnowledgeIndexer
    from app.services.retriever import KnowledgeRetriever
    from app.services.retrieval_gate import score
    from app.services.sources import classify_visibility, doc_title
    from tests.retrieval_replay import (
        DIMENSIONS, ReplayEmbedder, docs_questions, encode_vector, negative_questions, seed, sha256,
    )

    voyage = VoyageEmbedder(MODEL)

    class Recorder:
        model_id = voyage.model_id
        dimensions = voyage.dimensions
        vectors: dict[str, str] = {}

        def embed_documents(self, texts):
            out = voyage.embed_documents(texts)
            for t, v in zip(texts, out):
                self.vectors[sha256(t)] = encode_vector(v)
            return out

        def embed_query(self, text):
            return voyage.embed_query(text)

    config = KnowledgeIndexer()._load_config()
    sources = []
    for path in discover(config):
        if classify_visibility(path) == "internal":
            continue
        content = (REPO_ROOT / path).read_text(encoding="utf-8")
        sources.append({
            "source": path, "type": "docs", "title": doc_title(content, path),
            "url": None, "visibility": "public", "text": content,
        })
    questions = docs_questions()
    sources = select(sources, {e for q in questions for e in q.expected})
    print(f"{len(sources)} sources in the fixture")

    await KnowledgeIndexer().init_vector_store()
    async with engine.begin() as conn:
        await conn.execute(sql("TRUNCATE TABLE knowledge_items RESTART IDENTITY"))
    recorder = Recorder()
    await seed({}, recorder, sources=sources)
    print(f"{len(recorder.vectors)} chunk vectors")

    negatives = negative_questions()
    queries = embed_queries(voyage, [q.question for q in questions] + [q for _, q in negatives])

    fixture = {
        "model_id": MODEL, "dimensions": DIMENSIONS, "built_at": date.today().isoformat(),
        "baseline": {"hit_at_5": 0.0, "mrr": 0.0},
        "sources": sources, "vectors": recorder.vectors, "queries": queries,
    }
    replay = ReplayEmbedder(fixture)
    ranked = {}
    for q in questions:
        rows = await KnowledgeRetriever().find_relevant_docs(
            q.question, top_k=5, embedder=replay, recency_boost=False
        )
        ranked[q.id] = [r["source"] for r in rows]
    result = score(ranked, questions)
    fixture["baseline"] = {"hit_at_5": result.hit_at_5, "mrr": result.mrr}

    async def search(question):
        return await KnowledgeRetriever().find_relevant_docs(
            question, top_k=5, embedder=replay, recency_boost=False
        )

    fixture["best_distance"] = await best_distances(
        search, [(q.id, q.question) for q in questions], negatives
    )
    print(f"baseline: hit@5 {result.hit_at_5:.3f}, MRR {result.mrr:.3f}")
    await engine.dispose()
    return fixture


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--confirm-live", action="store_true", help="acknowledge that Voyage bills")
    args = parser.parse_args(argv)
    if not args.confirm_live:
        print("Refusing to run: this embeds the whole docs corpus with Voyage, which bills. "
              "Pass --confirm-live to go ahead.", file=sys.stderr)
        return 2
    if not os.environ.get("VOYAGE_API_KEY"):
        print("Refusing to run: VOYAGE_API_KEY is not set.", file=sys.stderr)
        return 2
    scratch = os.environ.get("TEST_DATABASE_URL")
    if not scratch:
        print("Refusing to run: set TEST_DATABASE_URL to a scratch pgvector database "
              "(the build empties knowledge_items).", file=sys.stderr)
        return 2
    # The build empties knowledge_items, so it may only point at a throwaway local database.
    host = urlsplit(scratch).hostname
    if host not in ("localhost", "127.0.0.1"):
        print(f"Refusing to run: TEST_DATABASE_URL must be on localhost or 127.0.0.1, not {host!r} "
              "(the build empties knowledge_items).", file=sys.stderr)
        return 2
    if scratch == os.environ.get("DATABASE_URL"):
        print("Refusing to run: TEST_DATABASE_URL equals DATABASE_URL; use a separate scratch database.",
              file=sys.stderr)
        return 2
    os.environ["DATABASE_URL"] = scratch
    sys.path.insert(0, str(ENGINE_DIR))

    fixture = asyncio.run(_build())
    data = json.dumps(fixture, separators=(",", ":"))
    if len(data.encode()) > MAX_BYTES:
        print(f"Refusing to write: fixture is {len(data) / 1e6:.1f} MB, over the 8 MB limit.", file=sys.stderr)
        return 1
    OUTPUT.write_text(data)
    print(f"wrote {OUTPUT} ({len(data) / 1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
