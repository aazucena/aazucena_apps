"""Rin's keeper rules, held in code.

The intent step reads the visitor's stated purpose (only when written) and the
purposes that would lead to different answers. The answer step gets the rules
as a system message that sits outside any prompt pulled from the hub, so a hub
edit cannot remove them.
"""

import json
from dataclasses import dataclass
from typing import Any, Optional

from langchain_core.messages import BaseMessage, SystemMessage

MAX_PURPOSE_CHARS = 100
MAX_PURPOSES = 3

INTENT_FORMAT_RULES = (
    "Answer only with JSON of this shape: "
    '{"reasoning": "...", "intent": "...", "stated_purpose": null, "candidate_purposes": []}. '
    "stated_purpose is the purpose the visitor wrote in their own words, or null. "
    "Never infer a purpose the visitor did not write. "
    "candidate_purposes lists up to 3 purposes, each one short line, only when different purposes "
    "would lead to different answers to this question; otherwise it is []."
)


@dataclass(frozen=True)
class IntentResult:
    intent: str
    reasoning: str
    stated_purpose: Optional[str]
    candidate_purposes: tuple[str, ...]


def clean_purpose(value: Any) -> Optional[str]:
    """A purpose is one non-empty line of at most MAX_PURPOSE_CHARS; anything else is None."""
    if not isinstance(value, str):
        return None
    if "\n" in value or "\r" in value:
        return None
    value = value.strip()
    if not value or len(value) > MAX_PURPOSE_CHARS:
        return None
    return value


def _clean_candidates(values: Any) -> tuple[str, ...]:
    if not isinstance(values, list):
        return ()
    seen: set[str] = set()
    kept: list[str] = []
    for value in values:
        cleaned = clean_purpose(value)
        if cleaned is None or cleaned.lower() in seen:
            continue
        seen.add(cleaned.lower())
        kept.append(cleaned)
        if len(kept) == MAX_PURPOSES:
            break
    return tuple(kept)


def parse_intent(text: str) -> IntentResult:
    fallback = IntentResult("GENERAL_INFO", text, None, ())
    try:
        data = json.loads(text)
    except (TypeError, ValueError):
        return fallback
    if not isinstance(data, dict):
        return fallback
    intent = data.get("intent")
    reasoning = data.get("reasoning")
    if not isinstance(intent, str) or not isinstance(reasoning, str):
        if not isinstance(intent, str) and not isinstance(reasoning, str):
            return fallback
        intent = intent if isinstance(intent, str) else "GENERAL_INFO"
        reasoning = reasoning if isinstance(reasoning, str) else ""
    return IntentResult(
        intent,
        reasoning,
        clean_purpose(data.get("stated_purpose")),
        _clean_candidates(data.get("candidate_purposes")),
    )


def should_ask(stated: Optional[str], candidates: tuple[str, ...]) -> bool:
    return stated is None and len(candidates) >= 2


def answer_rules(facts: dict, stated: Optional[str], candidates: tuple[str, ...]) -> str:
    """Rules for the answer step. The facts part is filled in by a later task."""
    parts: list[str] = []
    if should_ask(stated, candidates):
        named = "\n".join(f"- {c}" for c in candidates)
        parts.append(
            "The visitor has not said what they want this for, and the purposes below would lead to "
            "different answers. Do not answer the question yet. Name each purpose and ask which one "
            "the visitor means.\n" + named
        )
    elif stated:
        parts.append(
            f"The visitor stated this purpose: {stated}. Show first the facts that bear on it, then "
            "leave the visitor to judge whether they serve it."
        )
    return "\n\n".join(parts)


def with_rules(messages: list[BaseMessage], rules: str) -> list[BaseMessage]:
    """Insert the rules directly after the leading run of system messages."""
    if not rules:
        return list(messages)
    index = 0
    while index < len(messages) and isinstance(messages[index], SystemMessage):
        index += 1
    return [*messages[:index], SystemMessage(content=rules), *messages[index:]]
