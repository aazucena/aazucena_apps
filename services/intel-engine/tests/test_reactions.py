import json
from pathlib import Path

import pytest
import regex

from app.core.reactions import (
    MAX_REACTIONS,
    apply_change,
    hash_visitor,
    is_valid_reaction,
    sign,
    verify,
    visitor_score,
)

CASES = json.loads((Path(__file__).parent / "fixtures" / "reaction_cases.json").read_text())


def test_reaction_validation():
    for ok in ["👍", "🤔", "👨‍👩‍👧", "🇨🇦", "👍🏽", "🏴󠁧󠁢󠁳󠁣󠁴󠁿"]:
        assert is_valid_reaction(ok), ok
    for bad in ["", "a", "👍👍", "<b>", "1", "x" * 17]:
        assert not is_valid_reaction(bad), bad
    tall = "\u200d".join(p + "\U0001F3FD" for p in "👨👩👧👦")
    assert len(regex.findall(r"\X", tall)) == 1 and len(tall.encode()) > 32
    assert not is_valid_reaction(tall)


def test_a_joiner_must_join_two_pictographs():
    # "👍" plus a stray joiner is one grapheme: a lookalike that would skip the thumb rule.
    for bad in ["👍\u200d", "\u200d👍", "👍\u200d\ufe0f", "👍\ufe0f\u200d", "👍\U0001F3FD\u200d", "🤔\u200d", "\u200d", "👍\u200d\u200d👍"]:
        assert not is_valid_reaction(bad), repr(bad)
    for ok in ["👨\u200d👩\u200d👧", "🏳\ufe0f\u200d🌈", "👍🏽", "👨🏽\u200d💻", "❤\ufe0f\u200d🔥", "🐻\u200d❄\ufe0f"]:
        assert is_valid_reaction(ok), repr(ok)


def test_only_emoji_code_points_are_accepted():
    # Each is one grapheme that would show as 👍 yet not compare as a thumb.
    for bad in ["👍\u200c", "👍\u0301", "👍\u20e3", "👍\U000E0041\U000E007F"]:
        assert not is_valid_reaction(bad), repr(bad)
    assert is_valid_reaction("🏴\U000E0067\U000E0062\U000E0073\U000E0063\U000E0074\U000E007F")


def test_thumb_cancel_still_sees_a_toned_thumb():
    assert apply_change(("👎", "🤔"), "👍🏽", "add").emojis == ("🤔", "👍🏽")
    assert apply_change(("👍🏽", "🤔"), "👎", "add").emojis == ("🤔", "👎")


def test_add_remove_and_noop():
    first = apply_change((), "🤔", "add")
    assert first.emojis == ("🤔",) and first.changed and first.error is None
    again = apply_change(first.emojis, "🤔", "add")
    assert again.emojis == ("🤔",) and not again.changed
    gone = apply_change(first.emojis, "💡", "remove")
    assert gone.emojis == ("🤔",) and not gone.changed


def test_thumbs_cancel():
    assert apply_change(("👎", "🤔"), "👍", "add").emojis == ("🤔", "👍")


def test_cap():
    full = ("🤔", "💡", "🔥", "🎉", "🚀")
    assert len(full) == MAX_REACTIONS
    capped = apply_change(full, "❤️", "add")
    assert capped.error == "cap" and capped.emojis == full and not capped.changed
    fewer = apply_change(full, "🚀", "remove").emojis
    assert apply_change(fewer, "❤️", "add").emojis[-1] == "❤️"


def test_visitor_score():
    assert visitor_score(("👍",), ()) == 1.0
    assert visitor_score(("👎", "🤔"), ("positive",)) == 0.0
    assert visitor_score(("🤔",), ()) is None
    assert visitor_score((), ("neutral",)) == 0.0
    assert visitor_score(("👍🏽",), ()) == 1.0
    assert visitor_score(("👎🏿",), ()) == -1.0
    assert visitor_score(("👍\ufe0f",), ()) == 1.0


def test_sign_and_verify(monkeypatch):
    monkeypatch.setenv("REACTION_SECRET", "s")
    token = sign("abc")
    assert token and verify("abc", token)
    assert not verify("other", token)
    assert not verify("abc", "")
    monkeypatch.delenv("REACTION_SECRET")
    assert sign("abc") is None
    assert not verify("abc", token)


def test_verify_rejects_non_ascii_token(monkeypatch):
    monkeypatch.setenv("REACTION_SECRET", "s")
    assert verify("abc", "é") is False


def test_hash_visitor_is_stable_and_short():
    assert hash_visitor("v1") == hash_visitor("v1")
    assert len(hash_visitor("v1")) == 16
    assert hash_visitor("v1") != hash_visitor("v2")


@pytest.mark.parametrize("case", CASES)
def test_shared_cases(case):
    result = apply_change(tuple(case["current"]), case["emoji"], case["action"])
    if case["expect"] == "cap":
        assert result.error == "cap" and result.emojis == tuple(case["current"])
    else:
        assert result.error is None and result.emojis == tuple(case["expect"])


def test_token_v2_shape_and_check(monkeypatch):
    from app.core.reactions import check_token

    monkeypatch.setenv("REACTION_SECRET", "s")
    token = sign("abc")
    issued, mac = token.split(".")
    assert issued.isdigit() and len(mac) == 64
    now = int(issued)
    assert check_token("abc", token, now=now) == "ok"
    assert check_token("abc", token, now=now + 86_400) == "ok"
    assert check_token("abc", token, now=now + 86_401) == "expired"
    assert check_token("abc", token, now=now - 60) == "ok"
    assert check_token("abc", token, now=now - 61) == "bad"
    assert check_token("other", token, now=now) == "bad"
    for junk in ("", "x", "1." + "a" * 64, "abc." + mac, token + "0", "." + mac, issued + "."):
        assert check_token("abc", junk, now=now) == "bad", junk
    monkeypatch.delenv("REACTION_SECRET")
    assert check_token("abc", token, now=now) == "bad"
