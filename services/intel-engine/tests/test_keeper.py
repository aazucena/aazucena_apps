import json

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.keeper import clean_purpose, parse_intent, should_ask, with_rules


def test_parse_full_json():
    text = json.dumps(
        {"reasoning": "r", "intent": "PROJECT", "stated_purpose": "replicate it", "candidate_purposes": ["a", "b"]}
    )
    result = parse_intent(text)
    assert result.intent == "PROJECT" and result.reasoning == "r"
    assert result.stated_purpose == "replicate it"
    assert result.candidate_purposes == ("a", "b")


def test_parse_non_json_falls_back():
    result = parse_intent("not json")
    assert (result.intent, result.reasoning) == ("GENERAL_INFO", "not json")
    assert result.stated_purpose is None and result.candidate_purposes == ()


def test_purposes_are_cleaned():
    text = json.dumps(
        {
            "reasoning": "r",
            "intent": "X",
            "stated_purpose": None,
            "candidate_purposes": ["x" * 101, "two\nlines", "Learn", " learn ", "Hire", "Copy"],
        }
    )
    assert parse_intent(text).candidate_purposes == ("Learn", "Hire", "Copy")
    four = json.dumps({"reasoning": "r", "intent": "X", "candidate_purposes": ["a", "b", "c", "d"]})
    assert parse_intent(four).candidate_purposes == ("a", "b", "c")
    assert clean_purpose("  ok ") == "ok" and clean_purpose("  ") is None and clean_purpose(None) is None


def test_should_ask():
    assert should_ask(None, ("a", "b")) is True
    assert should_ask("a", ("a", "b")) is False
    assert should_ask(None, ("a",)) is False


def test_with_rules_after_leading_system():
    s1, s2, h = SystemMessage(content="1"), SystemMessage(content="2"), HumanMessage(content="q")
    out = with_rules([s1, s2, h], "RULES")
    assert out[2].content == "RULES" and isinstance(out[2], SystemMessage) and out[3] is h
    out = with_rules([h], "RULES")
    assert out[0].content == "RULES" and out[1] is h
