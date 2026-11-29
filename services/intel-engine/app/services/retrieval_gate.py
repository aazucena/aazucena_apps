"""The comparison gate: does Qwen retrieve at least as well as Voyage on this corpus?

Scores two embedders on one committed question set with hit@5 and MRR, then
applies the decision rule from docs/features/retrieval-and-models.md.
"""

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from app.services.embedder import Embedder

MIN_QUESTIONS = 15
MAX_QUESTIONS = 20
MIN_DOCS_QUESTIONS = 5
MIN_STRAPI_QUESTIONS = 5
STRAPI_PREFIX = "strapi:"

# Qwen may trail Voyage's MRR by this much and still win on cost and openness.
MAX_MRR_LOSS = 0.05


@dataclass(frozen=True)
class Question:
    id: str
    question: str
    expected: tuple[str, ...]
    draft: bool


@dataclass(frozen=True)
class Score:
    hit_at_5: float
    mrr: float


def _is_strapi(question: Question) -> bool:
    return question.draft or any(key.startswith(STRAPI_PREFIX) for key in question.expected)


def load_questions(path: Path, *, live: bool) -> list[Question]:
    """Load and validate the question set; a live run refuses unfilled drafts."""
    raw = json.loads(Path(path).read_text())
    items = raw["questions"] if isinstance(raw, dict) else raw
    questions = [
        Question(
            id=item["id"],
            question=item["question"],
            expected=tuple(item.get("expected", [])),
            draft=bool(item.get("draft", False)),
        )
        for item in items
    ]

    if not MIN_QUESTIONS <= len(questions) <= MAX_QUESTIONS:
        raise ValueError(
            f"need {MIN_QUESTIONS} to {MAX_QUESTIONS} questions, got {len(questions)}"
        )
    ids = [q.id for q in questions]
    if len(set(ids)) != len(ids):
        raise ValueError("question ids must be unique")
    if sum(1 for q in questions if not _is_strapi(q)) < MIN_DOCS_QUESTIONS:
        raise ValueError(f"need at least {MIN_DOCS_QUESTIONS} docs questions")
    if sum(1 for q in questions if _is_strapi(q)) < MIN_STRAPI_QUESTIONS:
        raise ValueError(f"need at least {MIN_STRAPI_QUESTIONS} Strapi questions")
    for q in questions:
        if not q.draft and not q.expected:
            raise ValueError(f"question {q.id} has no expected sources and is not a draft")

    if live:
        drafts = [q.id for q in questions if q.draft]
        if drafts:
            raise ValueError(
                "a live run needs every question filled in; still drafts: " + ", ".join(drafts)
            )
    return questions


def hit_at_k(ranked: list[str], expected: set[str], k: int = 5) -> bool:
    return any(source in expected for source in ranked[:k])


def reciprocal_rank(ranked: list[str], expected: set[str], k: int = 5) -> float:
    for rank, source in enumerate(ranked[:k], start=1):
        if source in expected:
            return 1 / rank
    return 0.0


def score(ranked_by_question: dict[str, list[str]], questions: list[Question]) -> Score:
    """Mean hit@5 and MRR; a question with no ranked list scores as a miss."""
    if not questions:
        return Score(0.0, 0.0)
    hits = 0.0
    reciprocal = 0.0
    for q in questions:
        ranked = ranked_by_question.get(q.id, [])
        expected = set(q.expected)
        hits += hit_at_k(ranked, expected)
        reciprocal += reciprocal_rank(ranked, expected)
    return Score(hit_at_5=hits / len(questions), mrr=reciprocal / len(questions))


def decide(voyage: Score, qwen: Score) -> Literal["switch", "try-4b"]:
    """Switch when Qwen's hit@5 is no lower and its MRR trails by at most 0.05.

    The 4B model needs a vector column migration, which this plan does not build.
    """
    if qwen.hit_at_5 >= voyage.hit_at_5 and voyage.mrr - qwen.mrr <= MAX_MRR_LOSS + 1e-9:
        return "switch"
    return "try-4b"


async def run_gate(
    questions: list[Question],
    search: Callable[[str, Embedder], Awaitable[list[str]]],
    embedders: dict[str, Embedder],
) -> dict[str, Score]:
    """Run every question through `search` once per embedder and score each."""
    scores: dict[str, Score] = {}
    for name, embedder in embedders.items():
        ranked = {q.id: await search(q.question, embedder) for q in questions}
        scores[name] = score(ranked, questions)
    return scores
