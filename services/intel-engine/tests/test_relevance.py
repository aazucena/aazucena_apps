from pathlib import Path

from app.services import relevance
from app.services.relevance import close_distance, record_facts


def docs(*distances):
    return [{"source": "s", "title": f"t{i}", "url": None, "distance": d} for i, d in enumerate(distances)]


def test_close_passages_kept_in_order():
    facts = record_facts(docs(0.2, 0.69, 0.71), "")
    assert [d["distance"] for d in facts.close] == [0.2, 0.69]
    assert facts.nearest_distance == 0.2


def test_nothing_close():
    facts = record_facts(docs(0.9), "")
    assert facts.close == ()
    assert facts.nearest_distance == 0.9
    assert facts.nothing_close is True
    empty = record_facts([], "")
    assert empty.nearest_distance is None
    assert empty.nothing_close is True


def test_experts_count_as_record():
    facts = record_facts(docs(0.9), "career rows")
    assert facts.experts_answered is True
    assert facts.nothing_close is False


def test_bad_env_falls_back(monkeypatch):
    for bad in ("abc", "3"):
        monkeypatch.setenv("CLOSE_DISTANCE", bad)
        assert close_distance() == 0.70


def test_module_states_no_verdict():
    source = Path(relevance.__file__).read_text().lower()
    for word in ("strong", "weak", "relevant", "answers"):
        assert word not in source
