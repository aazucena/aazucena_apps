"""Plain facts about what retrieval found. Reports; never decides."""

import os
from dataclasses import dataclass

DEFAULT_CLOSE_DISTANCE = 0.70


def close_distance() -> float:
    """Cosine-distance cutoff from CLOSE_DISTANCE; a bad value falls back with one warning."""
    raw = os.environ.get("CLOSE_DISTANCE")
    if raw is None or raw.strip() == "":
        return DEFAULT_CLOSE_DISTANCE
    try:
        value = float(raw)
    except ValueError:
        value = None
    if value is None or not (0 < value <= 2):
        print(f"[relevance] CLOSE_DISTANCE={raw!r} is not a number in (0, 2]; using {DEFAULT_CLOSE_DISTANCE}")
        return DEFAULT_CLOSE_DISTANCE
    return value


@dataclass(frozen=True)
class RecordFacts:
    close: tuple[dict, ...]
    nearest_distance: float | None
    experts_answered: bool

    @property
    def nothing_close(self) -> bool:
        return not self.close and not self.experts_answered

    def to_dict(self) -> dict:
        return {
            "close": [
                {
                    "source": d.get("source"),
                    "title": d.get("title"),
                    "url": d.get("url"),
                    "distance": d.get("distance"),
                }
                for d in self.close
            ],
            "nearest_distance": self.nearest_distance,
            "experts_answered": self.experts_answered,
        }


def record_facts(docs: list[dict], expert_context: str) -> RecordFacts:
    cutoff = close_distance()
    measured = [d for d in docs if d.get("distance") is not None]
    close = tuple(d for d in measured if d["distance"] <= cutoff)
    nearest = min((d["distance"] for d in measured), default=None)
    return RecordFacts(close, nearest, expert_context.strip() != "")
