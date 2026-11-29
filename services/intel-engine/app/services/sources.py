"""Facts about a doc that the index records: who may see it, where it lives, what it is called."""

import os
import re
from typing import Literal

INTERNAL_PREFIXES = ("docs/incidents/", "docs/audits/")


def classify_visibility(path: str) -> Literal["public", "internal"]:
    """Incidents, audits, SECURITY.md, any `security` path segment and any file
    name with the word `security` (split on `_`, `-` and `.`) stay internal."""
    normalized = path.replace("\\", "/").lstrip("/")
    if normalized.startswith(INTERNAL_PREFIXES) or normalized == "SECURITY.md":
        return "internal"
    if any(segment.lower() == "security" for segment in normalized.split("/")):
        return "internal"
    stem = os.path.splitext(os.path.basename(normalized))[0]
    if "security" in re.split(r"[_.-]", stem.lower()):
        return "internal"
    return "public"


def doc_url(path: str) -> str | None:
    """Link to the file on GitHub's main branch, or None when GITHUB_REPO is unset."""
    repo = os.getenv("GITHUB_REPO", "")
    if not repo:
        return None
    return f"https://github.com/{repo}/blob/main/{path.lstrip('/')}"


def doc_title(text: str, path: str) -> str:
    """The first `# ` heading, else the file name without its extension."""
    match = re.search(r"^# +(.+?)\s*$", text, re.MULTILINE)
    if match:
        return match.group(1)
    return os.path.splitext(os.path.basename(path))[0]
