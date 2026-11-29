import json
import re
import sys
from pathlib import Path

import pytest

from app.services.indexer import KnowledgeIndexer
from app.services.retrieval_gate import (
    Question,
    Score,
    decide,
    hit_at_k,
    load_questions,
    reciprocal_rank,
    run_gate,
    score,
)
from app.services.sources import classify_visibility

ENGINE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = ENGINE_DIR.parents[1]
FIXTURE = ENGINE_DIR / "tests" / "fixtures" / "retrieval_questions.json"


def _is_strapi(question: Question) -> bool:
    return question.draft or any(e.startswith("strapi:") for e in question.expected)


def test_hit_at_k_and_reciprocal_rank():
    ranked = ["a", "b", "c"]
    assert hit_at_k(ranked, {"c"}) is True
    assert reciprocal_rank(ranked, {"c"}) == pytest.approx(1 / 3)
    assert hit_at_k(ranked, {"z"}) is False
    assert reciprocal_rank(ranked, {"z"}) == 0
    # a match past k does not count
    assert hit_at_k(["a", "b", "c"], {"c"}, k=2) is False
    assert reciprocal_rank(["a", "b", "c"], {"c"}, k=2) == 0


def test_score_averages_over_questions():
    questions = [
        Question("q1", "one", ("a",), False),
        Question("q2", "two", ("c",), False),
        Question("q3", "three", ("z",), False),
        Question("q4", "four", ("a",), False),
    ]
    ranked = {
        "q1": ["a", "b"],  # hit, rr 1
        "q2": ["a", "b", "c"],  # hit, rr 1/3
        "q3": ["a", "b"],  # miss
        "q4": ["b", "a"],  # hit, rr 1/2
    }
    result = score(ranked, questions)
    assert result.hit_at_5 == pytest.approx(3 / 4)
    assert result.mrr == pytest.approx((1 + 1 / 3 + 0 + 1 / 2) / 4)


@pytest.mark.parametrize(
    "qwen,verdict",
    [
        (Score(0.90, 0.80), "switch"),
        (Score(0.90, 0.76), "switch"),
        (Score(0.90, 0.74), "try-4b"),
        (Score(0.85, 0.90), "try-4b"),
    ],
)
def test_decide_follows_the_rule(qwen, verdict):
    assert decide(Score(0.90, 0.80), qwen) == verdict


def test_committed_questions_load_for_tests():
    questions = load_questions(FIXTURE, live=False)
    assert len(questions) == 18
    assert len({q.id for q in questions}) == 18
    assert sum(1 for q in questions if not _is_strapi(q)) >= 5
    assert sum(1 for q in questions if _is_strapi(q)) >= 5


def test_live_load_refuses_drafts():
    with pytest.raises(ValueError) as error:
        load_questions(FIXTURE, live=True)
    drafts = [q.id for q in load_questions(FIXTURE, live=False) if q.draft]
    assert drafts
    for draft_id in drafts:
        assert draft_id in str(error.value)


def test_load_rejects_bad_sets(tmp_path):
    def write(items):
        path = tmp_path / "q.json"
        path.write_text(json.dumps(items))
        return path

    base = json.loads(FIXTURE.read_text())
    questions = base["questions"] if isinstance(base, dict) else base

    with pytest.raises(ValueError, match="15"):
        load_questions(write({"questions": questions[:10]}), live=False)

    duplicated = [dict(q) for q in questions]
    duplicated[1]["id"] = duplicated[0]["id"]
    with pytest.raises(ValueError, match="unique"):
        load_questions(write({"questions": duplicated}), live=False)


def test_docs_questions_point_at_files_that_exist_and_are_public():
    config = json.loads((ENGINE_DIR / "intel.config.json").read_text())["indexing"]
    includes = [KnowledgeIndexer._glob_to_regex(p) for p in config["include"]]
    excludes = [KnowledgeIndexer._glob_to_regex(p) for p in config["exclude"]]

    docs_questions = [q for q in load_questions(FIXTURE, live=False) if not _is_strapi(q)]
    assert len(docs_questions) == 12
    for question in docs_questions:
        assert question.expected, question.id
        for path in question.expected:
            assert (REPO_ROOT / path).is_file(), f"{question.id}: {path} does not exist"
            assert classify_visibility(path) == "public", f"{question.id}: {path} is internal"
            assert any(p.match(path) for p in includes), f"{question.id}: {path} not included"
            assert not any(p.match(path) for p in excludes), f"{question.id}: {path} excluded"


def test_strapi_questions_are_drafts_until_the_owner_fills_them():
    for question in load_questions(FIXTURE, live=False):
        if question.draft:
            assert question.expected == ()
        else:
            assert question.expected
    strapi = [q for q in load_questions(FIXTURE, live=False) if _is_strapi(q)]
    assert len(strapi) == 6


async def test_run_gate_scores_each_embedder():
    questions = [
        Question("q1", "one", ("a",), False),
        Question("q2", "two", ("b",), False),
    ]
    results_by_model = {
        "voyage": {"one": ["a", "x"], "two": ["b", "x"]},
        "gateway": {"one": ["x", "a"], "two": ["y", "z"]},
    }
    embedders = {"voyage": object(), "gateway": object()}
    names = {id(v): k for k, v in embedders.items()}

    async def search(question: str, embedder) -> list[str]:
        return results_by_model[names[id(embedder)]][question]

    scores = await run_gate(questions, search, embedders)
    assert scores["voyage"] == Score(1.0, 1.0)
    assert scores["gateway"] == Score(0.5, 0.25)


def test_script_refuses_without_confirmation(capsys):
    scripts = str(ENGINE_DIR / "scripts")
    sys.path.insert(0, scripts)
    try:
        module = __import__("retrieval_gate")
        assert module.main([]) == 2
    finally:
        sys.path.remove(scripts)
        sys.modules.pop("retrieval_gate", None)
    assert "bill" in capsys.readouterr().err.lower()


async def test_script_searches_without_the_recency_boost(monkeypatch):
    """Qwen's rows are all fresh during the gate, so a recency boost would bias the verdict."""
    from unittest.mock import AsyncMock, MagicMock

    import app.services.embedder as embedder_module
    import app.services.indexer as indexer_module
    import app.services.retriever as retriever_module
    import app.services.strapi_source as strapi_module

    class Named:
        def __init__(self, model_id):
            self.model_id = model_id

    monkeypatch.setattr(embedder_module, "get_embedder", lambda name: Named(name))
    monkeypatch.setattr(
        indexer_module,
        "indexer",
        MagicMock(init_vector_store=AsyncMock(), index_github_docs=AsyncMock()),
    )
    monkeypatch.setattr(strapi_module, "index_strapi", AsyncMock())
    search = AsyncMock(return_value=[{"source": "docs/a.md"}])
    monkeypatch.setattr(retriever_module, "retriever", MagicMock(find_relevant_docs=search))

    scripts = str(ENGINE_DIR / "scripts")
    sys.path.insert(0, scripts)
    try:
        module = __import__("retrieval_gate")
        questions = [Question("q1", "one", ("docs/a.md",), False)]
        assert await module._run(questions) == 0
    finally:
        sys.path.remove(scripts)
        sys.modules.pop("retrieval_gate", None)
    assert search.await_count == 2
    assert all(call.kwargs["recency_boost"] is False for call in search.await_args_list)
