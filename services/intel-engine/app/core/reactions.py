"""Visitor reactions on Rin's answers: pure rules and the signed answer token."""

import hashlib
import hmac
import os
from dataclasses import dataclass
from typing import Literal

import regex

MAX_REACTIONS = 5
MAX_CHANGES_PER_HOUR = 60
MAX_EMOJI_BYTES = 32
THUMBS = ("👍", "👎")

_SKIN_TONES = regex.compile("[\U0001F3FB-\U0001F3FF]")


@dataclass(frozen=True)
class ChangeResult:
    emojis: tuple[str, ...]
    changed: bool
    error: str | None


def is_valid_reaction(emoji: str) -> bool:
    """True for one grapheme of at most 32 bytes that is a pictograph or a flag."""
    if not emoji or len(emoji.encode("utf-8")) > MAX_EMOJI_BYTES:
        return False
    if len(regex.findall(r"\X", emoji)) != 1:
        return False
    if regex.search(r"\p{Extended_Pictographic}", emoji):
        return True
    return len(regex.findall(r"\p{Regional_Indicator}", emoji)) == 2


def _thumb_base(emoji: str) -> str:
    return _SKIN_TONES.sub("", emoji)


def apply_change(
    current: tuple[str, ...], emoji: str, action: Literal["add", "remove"]
) -> ChangeResult:
    """Add or remove one reaction; a thumb cancels the opposite thumb; five at most."""
    if action == "remove":
        if emoji not in current:
            return ChangeResult(current, False, None)
        return ChangeResult(tuple(e for e in current if e != emoji), True, None)
    if emoji in current:
        return ChangeResult(current, False, None)
    base = _thumb_base(emoji)
    kept = current
    if base in THUMBS:
        opposite = THUMBS[1] if base == THUMBS[0] else THUMBS[0]
        kept = tuple(e for e in current if _thumb_base(e) != opposite)
    if len(kept) >= MAX_REACTIONS:
        return ChangeResult(current, False, "cap")
    return ChangeResult(kept + (emoji,), True, None)


def visitor_score(
    emojis: tuple[str, ...],
    tones: tuple[Literal["positive", "neutral", "negative"], ...],
) -> float | None:
    """Average of thumb votes and tones (+1, 0, -1); None when there are none."""
    values = [1.0 for e in emojis if e == "👍"] + [-1.0 for e in emojis if e == "👎"]
    values += [{"positive": 1.0, "neutral": 0.0, "negative": -1.0}[t] for t in tones]
    return sum(values) / len(values) if values else None


def reaction_secret() -> str | None:
    """The signing secret from the environment, read at call time."""
    return os.environ.get("REACTION_SECRET") or None


def sign(trajectory_id: str) -> str | None:
    """Hex HMAC-SHA256 of the trajectory id, or None without a secret."""
    secret = reaction_secret()
    if secret is None:
        return None
    return hmac.new(secret.encode(), trajectory_id.encode(), hashlib.sha256).hexdigest()


def verify(trajectory_id: str, token: str) -> bool:
    """True when the token matches the trajectory id; False without a secret."""
    expected = sign(trajectory_id)
    if expected is None or not token:
        return False
    return hmac.compare_digest(expected, token)


def hash_visitor(visitor_id: str) -> str:
    """First 16 hex characters of the SHA-256 of the visitor id."""
    return hashlib.sha256(visitor_id.encode()).hexdigest()[:16]
