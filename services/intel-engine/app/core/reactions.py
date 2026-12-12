"""Visitor reactions on Rin's answers: pure rules and the signed answer token."""

import hashlib
import hmac
import os
import time
from dataclasses import dataclass
from typing import Literal

import regex

MAX_REACTIONS = 5
MAX_CHANGES_PER_HOUR = 60
MAX_EMOJI_BYTES = 32
THUMBS = ("👍", "👎")
_ZWJ = "\u200d"

_SKIN_TONES = regex.compile("[\U0001F3FB-\U0001F3FF\uFE0F\u200D]")
_MODIFIERS = regex.compile("[\U0001F3FB-\U0001F3FF\uFE0F]")
_PICTOGRAPH = regex.compile(r"\p{Extended_Pictographic}")
# Code points an emoji is made of: pictographs, flag letters, FE0F, skin tones, the
# joiner and the subdivision-flag tags (on a black flag only). Anything else (ZWNJ, a
# combining mark) is a lookalike.
_TAGS = regex.compile("[\U000E0020-\U000E007F]")
_NOT_EMOJI_PART = regex.compile(
    r"[^\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\U0001F3FB-\U0001F3FF\u200D\U000E0020-\U000E007F]"
)


@dataclass(frozen=True)
class ChangeResult:
    emojis: tuple[str, ...]
    changed: bool
    error: str | None


def is_valid_reaction(emoji: str) -> bool:
    """True for one grapheme of at most 32 bytes that is a pictograph or a flag.

    A joiner (U+200D) must sit directly between two pictographs, once FE0F and
    skin tones are set aside: any other joiner makes a lookalike, such as a 👍
    that skips the one-thumb rule.
    """
    if not emoji or len(emoji.encode("utf-8")) > MAX_EMOJI_BYTES:
        return False
    if _NOT_EMOJI_PART.search(emoji) or not _joiners_join(emoji):
        return False
    if _TAGS.search(emoji) and not emoji.startswith("\U0001F3F4"):
        return False
    if len(regex.findall(r"\X", emoji)) != 1:
        return False
    if regex.search(r"\p{Extended_Pictographic}", emoji):
        return True
    return len(regex.findall(r"\p{Regional_Indicator}", emoji)) == 2


def _joiners_join(emoji: str) -> bool:
    bare = _MODIFIERS.sub("", emoji)
    for i, ch in enumerate(bare):
        if ch != _ZWJ:
            continue
        if i == 0 or i == len(bare) - 1:
            return False
        if not (_PICTOGRAPH.fullmatch(bare[i - 1]) and _PICTOGRAPH.fullmatch(bare[i + 1])):
            return False
    return True


def _thumb_base(emoji: str) -> str:
    return _SKIN_TONES.sub("", emoji)


def apply_change(
    current: tuple[str, ...], emoji: str, action: Literal["add", "remove"]
) -> ChangeResult:
    """Add or remove one reaction; a thumb replaces any other thumb; five at most."""
    if action == "remove":
        if emoji not in current:
            return ChangeResult(current, False, None)
        return ChangeResult(tuple(e for e in current if e != emoji), True, None)
    if emoji in current:
        return ChangeResult(current, False, None)
    base = _thumb_base(emoji)
    kept = current
    if base in THUMBS:
        kept = tuple(e for e in current if _thumb_base(e) not in THUMBS)
    if len(kept) >= MAX_REACTIONS:
        return ChangeResult(current, False, "cap")
    return ChangeResult(kept + (emoji,), True, None)


def visitor_score(
    emojis: tuple[str, ...],
    tones: tuple[Literal["positive", "neutral", "negative"], ...],
) -> float | None:
    """Average of thumb votes and tones (+1, 0, -1); None when there are none."""
    values = [1.0 for e in emojis if _thumb_base(e) == "👍"]
    values += [-1.0 for e in emojis if _thumb_base(e) == "👎"]
    values += [{"positive": 1.0, "neutral": 0.0, "negative": -1.0}[t] for t in tones]
    return sum(values) / len(values) if values else None


def reaction_secret() -> str | None:
    """The signing secret from the environment, read at call time."""
    return os.environ.get("REACTION_SECRET") or None


REACTION_WINDOW_S = 86_400
_CLOCK_SKEW_S = 60


def _mac(secret: str, trajectory_id: str, issued_at: str) -> str:
    message = f"{trajectory_id}.{issued_at}".encode()
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def sign(trajectory_id: str, now: float | None = None) -> str | None:
    """Token `<issued_at_unix>.<hex HMAC>`, or None without a secret."""
    secret = reaction_secret()
    if secret is None:
        return None
    issued_at = str(int(time.time() if now is None else now))
    return f"{issued_at}.{_mac(secret, trajectory_id, issued_at)}"


def check_token(
    trajectory_id: str, token: str, now: float | None = None
) -> Literal["ok", "bad", "expired"]:
    """"ok" for a genuine token inside its window, "expired" for a genuine old one."""
    secret = reaction_secret()
    if secret is None or not token:
        return "bad"
    issued_at, dot, mac = token.partition(".")
    if not dot or not (issued_at.isascii() and issued_at.isdigit()) or len(issued_at) > 12:
        return "bad"
    expected = _mac(secret, trajectory_id, issued_at)
    if not hmac.compare_digest(expected.encode(), mac.encode()):
        return "bad"
    current = time.time() if now is None else now
    age = current - int(issued_at)
    if age < -_CLOCK_SKEW_S:
        return "bad"
    if age > REACTION_WINDOW_S:
        return "expired"
    return "ok"


def verify(trajectory_id: str, token: str) -> bool:
    """True when the token is genuine and inside its window; False without a secret."""
    return check_token(trajectory_id, token) == "ok"


def hash_visitor(visitor_id: str) -> str:
    """First 16 hex characters of the SHA-256 of the visitor id."""
    return hashlib.sha256(visitor_id.encode()).hexdigest()[:16]
