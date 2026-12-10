import re

from conftest import ENGINE_DIR

from app.core.reaction_reading import (
    MAX_MEANINGS,
    RIN_EMOTIONS,
    STREAK_LINE,
    Meaning,
    clean_meaning,
    parse_reading,
    streak_line,
)


def good(**extra):
    data = {
        "reaction_reading": "You reacted 🤔 to my last answer. Was it unclear?",
        "reaction_meanings": [
            {"text": "It was unclear", "tone": "negative"},
            {"text": "It made me think", "tone": "positive"},
        ],
        "rin_reaction": "💡",
        "emotion": "thinking",
    }
    data.update(extra)
    return data


def test_parse_reading_keeps_clean_meanings():
    result = parse_reading(good())
    assert result.reading == "You reacted 🤔 to my last answer. Was it unclear?"
    assert result.meanings == (
        Meaning("It was unclear", "negative"),
        Meaning("It made me think", "positive"),
    )
    assert result.rin_reaction == "💡"
    assert result.emotion == "thinking"


def test_parse_reading_keeps_three_at_most():
    meanings = [{"text": f"m{i}", "tone": "neutral"} for i in range(5)]
    assert len(parse_reading(good(reaction_meanings=meanings)).meanings) == MAX_MEANINGS == 3


def test_parse_reading_drops_bad_meanings():
    meanings = [
        {"text": "kept", "tone": "neutral"},
        {"text": "bad tone", "tone": "angry"},
        {"text": "x" * 101, "tone": "neutral"},
        {"text": "two\nlines", "tone": "neutral"},
        {"text": "   ", "tone": "neutral"},
        {"text": "hidden​char", "tone": "neutral"},
        {"text": "line sep", "tone": "neutral"},
        {"text": "nul\x00", "tone": "neutral"},
        {"text": 7, "tone": "neutral"},
        "not a dict",
        {"text": "KEPT", "tone": "positive"},  # same text as an earlier one, case ignored
        {"text": " padded ", "tone": "positive"},
    ]
    result = parse_reading(good(reaction_meanings=meanings))
    assert result.meanings == (Meaning("kept", "neutral"), Meaning("padded", "positive"))


def test_a_100_character_meaning_is_kept():
    result = parse_reading(good(reaction_meanings=[{"text": "y" * 100, "tone": "neutral"}]))
    assert result.meanings == (Meaning("y" * 100, "neutral"),)


def test_clean_meaning_matches_the_confirm_schema():
    import pydantic
    import pytest

    from app.api.schemas import ReactionConfirmRequest

    base = {"trajectory_id": "brain_abc", "reaction_token": "1.ab", "visitor_id": "v1", "tone": "neutral"}
    for text in ["ok", " ok ", "x" * 100, "x" * 101, "a\nb", "a b", "a​b", "", "  ", "tab\there"]:
        cleaned = clean_meaning(text)
        if cleaned is None:
            with pytest.raises(pydantic.ValidationError):
                ReactionConfirmRequest(**base, meaning=text)
        else:
            assert ReactionConfirmRequest(**base, meaning=text).meaning == cleaned


def test_parse_reading_drops_invalid_rin_reaction_and_unknown_emotion():
    result = parse_reading(good(rin_reaction="ok", emotion="furious"))
    assert result.rin_reaction is None
    assert result.emotion is None
    assert parse_reading(good(rin_reaction="😂😂")).rin_reaction is None


def test_parse_reading_drops_a_bad_reading():
    assert parse_reading(good(reaction_reading="line one\nline two")).reading is None
    assert parse_reading(good(reaction_reading="x" * 301)).reading is None
    assert parse_reading(good(reaction_reading=None)).reading is None
    assert parse_reading(good(reaction_reading="   ")).reading is None


def test_parse_reading_of_nothing():
    result = parse_reading({})
    assert (result.reading, result.meanings, result.rin_reaction, result.emotion) == (None, (), None, None)
    assert parse_reading("not a dict").meanings == ()  # type: ignore[arg-type]


def test_streak_line():
    assert STREAK_LINE == "I can't tell what {emojis} means on its own. Which is closer?"
    assert streak_line(["🤔", "😂"]) == "I can't tell what 🤔😂 means on its own. Which is closer?"
    assert streak_line([]) == "I can't tell what that means on its own. Which is closer?"


def test_rin_emotions_match_the_constants_package():
    source = (ENGINE_DIR.parent.parent / "packages/constants/src/rin.ts").read_text()
    block = re.search(r"RIN_EMOTIONS = \[(.*?)\] as const", source, re.S).group(1)
    assert RIN_EMOTIONS == tuple(re.findall(r"'([a-z]+)'", block))
    assert len(RIN_EMOTIONS) == 22


def test_a_reading_keeps_emoji_joiners_and_refuses_other_format_characters():
    family = "You reacted 👨\u200d👩\u200d👧 to my last answer. Was it about him?"
    assert parse_reading(good(reaction_reading=family)).reading == family
    scotland = "You reacted \U0001F3F4\U000E0067\U000E0062\U000E0073\U000E0063\U000E0074\U000E007F. Why?"
    assert parse_reading(good(reaction_reading=scotland)).reading == scotland
    for hidden in ("\u202e", "\u200b", "\u2066", "\ufeff"):
        assert parse_reading(good(reaction_reading=f"You reacted 🤔{hidden} to it?")).reading is None
