"""The relevance calibration turns best distances into a cutoff; no network, no database."""
import asyncio
import json
import sys
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE_DIR / "scripts"))

import build_retrieval_vectors as builder  # noqa: E402
from calibrate_relevance import calibrate, main  # noqa: E402
from tests.retrieval_replay import (  # noqa: E402
    QUESTIONS_PATH, decode_vector, negative_questions, query_key,
)

NEGATIVES = ENGINE_DIR / "tests" / "fixtures" / "retrieval_negatives.json"


def test_negatives_file_shape():
    items = json.loads(NEGATIVES.read_text())["questions"]
    assert len(items) == 8
    ids = [i["id"] for i in items]
    assert len(set(ids)) == 8
    positive_ids = {q["id"] for q in json.loads(QUESTIONS_PATH.read_text())["questions"]}
    assert not set(ids) & positive_ids
    assert all(i["question"].strip() for i in items)
    assert negative_questions() == [(i["id"], i["question"]) for i in items]


def test_calibrate_separated():
    best = {"positive": {"a": 0.20, "b": 0.30, "c": 0.40}, "negative": {"x": 0.60, "y": 0.70}}
    result = calibrate(best)
    assert result["close_distance"] == 0.5
    assert result["positive_max"] == 0.4
    assert result["negative_min"] == 0.6
    assert result["separated"] is True


def test_calibrate_overlapping_keeps_every_positive():
    best = {"positive": {"a": 0.3, "b": 0.65}, "negative": {"x": 0.55, "y": 0.8}}
    result = calibrate(best)
    assert result["close_distance"] == 0.65
    assert result["separated"] is False


def test_cli_refuses_without_fixture(tmp_path, capsys):
    assert main(["--fixture", str(tmp_path / "missing.json")]) == 2
    assert "retrieval_vectors.json" in capsys.readouterr().err


def test_cli_writes_calibration(tmp_path):
    fixture = tmp_path / "retrieval_vectors.json"
    fixture.write_text(json.dumps({"best_distance": {"positive": {"a": 0.2}, "negative": {"x": 0.6}}}))
    out = tmp_path / "cal.json"
    assert main(["--fixture", str(fixture), "--out", str(out)]) == 0
    assert json.loads(out.read_text())["close_distance"] == 0.4


class FakeVoyage:
    def __init__(self):
        self.asked = []

    def embed_query(self, text):
        self.asked.append(text)
        return [0.5] * 1024


def test_builder_embeds_negatives():
    voyage = FakeVoyage()
    positives = [("p1", "Why was Plausible removed?")]
    negatives = negative_questions()
    queries = builder.embed_queries(voyage, [q for _, q in positives] + [q for _, q in negatives])
    assert all(query_key(q) in queries for _, q in negatives)
    assert decode_vector(queries[query_key(positives[0][1])])[0] == 0.5

    async def search(question):
        return [{"distance": 0.4}, {"distance": 0.3}] if question == positives[0][1] else [{"distance": 0.7}]

    best = asyncio.run(builder.best_distances(search, positives, negatives))
    assert best["positive"] == {"p1": 0.3}
    assert set(best["negative"]) == {i for i, _ in negatives}
    assert len(best["negative"]) == 8
