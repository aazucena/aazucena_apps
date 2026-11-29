"""Index the portfolio's public CMS content (its knowledge export) next to the docs."""
import hashlib
import logging
import os
from urllib.parse import urlsplit

import httpx
from sqlalchemy import text

from app.core.database import AsyncSessionLocal
from app.services.embedder import Embedder, get_embedder
from app.services.indexer import is_current, write_source
from app.services.sync_lock import sync_lock

logger = logging.getLogger(__name__)

EXPORT_PATH = "/api/knowledge-export.json"
SOURCE_TYPES = {"project", "post", "service", "experience", "about"}
_REQUIRED_STRINGS = ("source_type", "key", "title", "url", "text")
LOCAL_HOSTS = {"localhost", "127.0.0.1"}


class StrapiSyncError(Exception):
    """The export could not be fetched or trusted; the index is left as it was."""


def _check_portfolio_url(base_url: str) -> None:
    """The engine sends its API key to this URL: https only, plain http for a local site."""
    parts = urlsplit(base_url)
    if parts.scheme == "https" and parts.hostname:
        return
    if parts.scheme == "http" and parts.hostname in LOCAL_HOSTS:
        return
    raise StrapiSyncError("PORTFOLIO_URL must be an https URL (plain http only for localhost or 127.0.0.1)")


def _valid_entry(entry: object) -> bool:
    return (
        isinstance(entry, dict)
        and all(isinstance(entry.get(k), str) and entry[k] for k in _REQUIRED_STRINGS)
        and entry["source_type"] in SOURCE_TYPES
    )


async def fetch_export(base_url: str, api_key: str, http: httpx.AsyncClient) -> list[dict]:
    """GET the portfolio's export. Raises StrapiSyncError on anything but a usable, non-empty list."""
    url = f"{base_url.rstrip('/')}{EXPORT_PATH}"
    try:
        response = await http.get(url, headers={"X-API-Key": api_key}, timeout=15)
    except httpx.HTTPError as e:
        raise StrapiSyncError(f"export request failed: {type(e).__name__}") from e
    if not response.is_success:
        raise StrapiSyncError(f"export answered HTTP {response.status_code}")
    try:
        body = response.json()
    except ValueError as e:
        raise StrapiSyncError("export is not JSON") from e
    entries = body.get("entries") if isinstance(body, dict) else None
    if not isinstance(entries, list) or not all(_valid_entry(e) for e in entries):
        raise StrapiSyncError("export has an invalid shape")
    if not entries:
        raise StrapiSyncError("export has zero entries")
    return entries


def _source(entry: dict) -> str:
    return f"strapi:{entry['source_type']}:{entry['key']}"


def _hash(entry: dict) -> str:
    joined = "\n".join((entry["title"], entry["url"], entry["text"]))
    return hashlib.md5(joined.encode("utf-8")).hexdigest()


async def index_strapi(
    force: bool = False,
    embedder: Embedder | None = None,
    http: httpx.AsyncClient | None = None,
) -> dict[str, int]:
    """Fetch the export and sync `type='strapi'` rows with it, one sync at a time.

    Returns counts for `indexed`, `skipped`, `removed` and `kept_types`. A failed
    fetch raises before the table is touched. `@aazucena/api` returns `[]` when
    Strapi fails, so a source type with no entries in the export keeps its rows
    (counted in `kept_types`) instead of being read as "all deleted".
    """
    async with sync_lock("strapi"):
        return await _index_strapi(force=force, embedder=embedder, http=http)


async def _index_strapi(
    force: bool,
    embedder: Embedder | None,
    http: httpx.AsyncClient | None,
) -> dict[str, int]:
    base_url = os.getenv("PORTFOLIO_URL", "")
    if not base_url:
        raise StrapiSyncError("PORTFOLIO_URL is not set")
    _check_portfolio_url(base_url)
    api_key = os.getenv("INTEL_ENGINE_API_KEY", "")

    if http is None:
        async with httpx.AsyncClient() as client:
            entries = await fetch_export(base_url, api_key, client)
    else:
        entries = await fetch_export(base_url, api_key, http)

    embedder = embedder or get_embedder()
    indexed = skipped = 0
    async with AsyncSessionLocal() as session:
        for entry in entries:
            source = _source(entry)
            content_hash = _hash(entry)
            try:
                if not force and await is_current(
                    session, source=source, content_hash=content_hash, model_id=embedder.model_id
                ):
                    skipped += 1
                    continue
                indexed += await write_source(
                    session,
                    source=source,
                    type="strapi",
                    title=entry["title"],
                    url=entry["url"],
                    visibility="public",
                    text=entry["text"],
                    content_hash=content_hash,
                    metadata={
                        "source_type": entry["source_type"],
                        "document_id": entry.get("document_id"),
                        "updated_at": entry.get("updated_at"),
                    },
                    embedder=embedder,
                )
            except Exception as e:
                # The source stays exported, so its old rows survive the cleanup below.
                logger.warning("strapi entry %s failed: %s: %s", source, type(e).__name__, e)
                await session.rollback()

        exported = {_source(e) for e in entries}
        exported_types = {e["source_type"] for e in entries}
        existing = await session.execute(
            text("SELECT DISTINCT source FROM knowledge_items WHERE type = 'strapi'")
        )
        stale: list[str] = []
        kept_types: set[str] = set()
        for (source,) in existing.fetchall():
            source_type = source.split(":", 2)[1] if source.count(":") >= 2 else ""
            if source_type not in exported_types:
                kept_types.add(source_type)
            elif source not in exported:
                stale.append(source)
        for source_type in sorted(kept_types):
            logger.warning(
                "strapi export has no %r entries; keeping the existing rows (CMS may be down)", source_type
            )
        if stale:
            await session.execute(
                text("DELETE FROM knowledge_items WHERE type = 'strapi' AND source = ANY(:sources)"),
                {"sources": stale},
            )
            await session.commit()

    return {"indexed": indexed, "skipped": skipped, "removed": len(stale), "kept_types": len(kept_types)}
