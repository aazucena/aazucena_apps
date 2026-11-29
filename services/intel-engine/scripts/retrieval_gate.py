"""Manual live comparison gate: indexes the corpus with Voyage and the gateway embedder,
scores both on tests/fixtures/retrieval_questions.json and prints the verdict.

Both APIs bill, so it runs only with --confirm-live and only on the owner's go.
It never changes EMBEDDER: each embedder is built by name and passed explicitly.

    python scripts/retrieval_gate.py --confirm-live
"""
import argparse
import asyncio
import sys
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parents[1]
QUESTIONS = ENGINE_DIR / "tests" / "fixtures" / "retrieval_questions.json"


async def _run(questions) -> int:
    # Heavy imports live here so importing this module never boots the app.
    from app.services.embedder import get_embedder
    from app.services.indexer import indexer
    from app.services.retrieval_gate import decide, run_gate
    from app.services.retriever import retriever
    from app.services.strapi_source import index_strapi

    embedders = {"voyage": get_embedder("voyage"), "gateway": get_embedder("gateway")}

    await indexer.init_vector_store()
    for name, embedder in embedders.items():
        print(f"Indexing with {name} ({embedder.model_id})...")
        await indexer.index_github_docs(embedder=embedder)
        await index_strapi(embedder=embedder)

    # No recency boost: the gateway's rows are all indexed now, Voyage's are older.
    async def search(question: str, embedder) -> list[str]:
        rows = await retriever.find_relevant_docs(
            question, top_k=5, include_internal=False, embedder=embedder, recency_boost=False
        )
        return [row["source"] for row in rows]

    scores = await run_gate(questions, search, embedders)

    print(f"\n{'model':<32}{'hit@5':>8}{'MRR':>8}")
    for name, result in scores.items():
        print(f"{embedders[name].model_id:<32}{result.hit_at_5:>8.3f}{result.mrr:>8.3f}")
    verdict = decide(scores["voyage"], scores["gateway"])
    print(f"\nVerdict: {verdict}")
    return 0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--confirm-live", action="store_true", help="acknowledge that Voyage and the gateway bill"
    )
    args = parser.parse_args(argv)
    if not args.confirm_live:
        print(
            "Refusing to run: this indexes the corpus with two embedders, and both the "
            "Voyage and AI Gateway APIs bill. Pass --confirm-live to go ahead.",
            file=sys.stderr,
        )
        return 2

    sys.path.insert(0, str(ENGINE_DIR))
    from app.services.retrieval_gate import load_questions

    try:
        questions = load_questions(QUESTIONS, live=True)
    except ValueError as error:
        print(f"Cannot run: {error}", file=sys.stderr)
        return 2
    return asyncio.run(_run(questions))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
