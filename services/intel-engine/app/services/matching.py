import re
from functools import lru_cache
from typing import Iterable


@lru_cache(maxsize=256)
def _pattern(keywords: tuple) -> "re.Pattern[str]":
    parts = [r"\s+".join(re.escape(word) for word in kw.split()) for kw in keywords]
    return re.compile(r"(?<!\w)(?:" + "|".join(parts) + r")(?!\w)", re.IGNORECASE)


def matches_any(text: str, keywords: Iterable[str]) -> bool:
    """True when any keyword appears in text as a whole word or phrase, ignoring case.

    "ai" does not match "said" and "path" does not match "pathology". A keyword
    matches only itself, so every inflection a question would use (plural,
    -ing, -ment) must be listed next to the base word.
    """
    keywords = tuple(k for k in keywords if k.strip())
    if not keywords:
        return False
    return _pattern(keywords).search(text) is not None
