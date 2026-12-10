"""Postgres store for visitor reactions and reading confirmations."""

import logging
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, InterfaceError, OperationalError, ProgrammingError
from sqlalchemy.exc import TimeoutError as PoolTimeout

from app.core.database import engine
from app.core.reactions import MAX_CHANGES_PER_HOUR, apply_change

logger = logging.getLogger(__name__)

GLOBAL_CHANGES_PER_MINUTE = 600
ANSWER_CHANGES_PER_MINUTE = 30
LOCK_TIMEOUT_MS = 2000
_LOCK_NOT_AVAILABLE = "55P03"
_UNDEFINED_TABLE = "42P01"


class StoreBusy(Exception):
    """The visitor's advisory lock was not free within LOCK_TIMEOUT_MS."""


class StoreUnavailable(Exception):
    """Postgres is unreachable or dropped the connection."""


@asynccontextmanager
async def _guarded():
    """Map database failures to StoreBusy and StoreUnavailable; others pass through.

    Both are logged by class name only: exception text can carry visitor ids.
    """
    try:
        yield
    except (StoreBusy, StoreUnavailable):
        raise
    except DBAPIError as exc:
        sqlstate = getattr(exc.orig, "sqlstate", None)
        if sqlstate == _LOCK_NOT_AVAILABLE:
            logger.warning("reaction store busy: %s", type(exc).__name__)
            raise StoreBusy from None
        unreachable = isinstance(exc, (OperationalError, InterfaceError)) or exc.connection_invalidated
        missing_table = isinstance(exc, ProgrammingError) and sqlstate == _UNDEFINED_TABLE
        if unreachable or missing_table:
            logger.warning("reaction store unavailable: %s", type(exc).__name__)
            raise StoreUnavailable from None
        raise
    except (OSError, PoolTimeout) as exc:
        logger.warning("reaction store unavailable: %s", type(exc).__name__)
        raise StoreUnavailable from None


async def _lock_visitor(conn, visitor_id: str) -> None:
    await conn.execute(text(f"SET LOCAL lock_timeout = '{LOCK_TIMEOUT_MS}ms'"))
    await conn.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:v, 0))"), {"v": visitor_id}
    )


async def _overloaded(conn) -> bool:
    count = await conn.execute(
        text("SELECT count(*) FROM visitor_reaction_changes WHERE at > now() - interval '60 seconds'")
    )
    return int(count.scalar_one()) >= GLOBAL_CHANGES_PER_MINUTE


async def _answer_limit(conn, trajectory_id: str) -> int | None:
    """None when the answer is under its per-minute ceiling, else seconds to wait (minimum 1)."""
    rows = await conn.execute(
        text(
            "SELECT count(*), "
            "greatest(1, ceil(extract(epoch FROM (min(at) + interval '60 seconds' - now()))))::int "
            "FROM visitor_reaction_changes "
            "WHERE trajectory_id = :t AND at > now() - interval '60 seconds'"
        ),
        {"t": trajectory_id},
    )
    count, wait = rows.one()
    if int(count) >= ANSWER_CHANGES_PER_MINUTE:
        return int(wait)
    return None


async def _hour_limit(conn, visitor_id: str) -> int | None:
    """None when the visitor is under the hourly limit, else seconds to wait (minimum 1)."""
    rows = await conn.execute(
        text(
            "SELECT count(*), "
            "greatest(1, ceil(extract(epoch FROM (min(at) + interval '1 hour' - now()))))::int "
            "FROM visitor_reaction_changes WHERE visitor_id = :v AND at > now() - interval '1 hour'"
        ),
        {"v": visitor_id},
    )
    count, wait = rows.one()
    if int(count) >= MAX_CHANGES_PER_HOUR:
        return int(wait)
    return None

_TABLES = (
    """
    CREATE TABLE IF NOT EXISTS visitor_reactions (
        trajectory_id TEXT NOT NULL,
        visitor_id TEXT NOT NULL,
        emoji TEXT NOT NULL,
        added_at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (trajectory_id, visitor_id, emoji)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS visitor_reaction_changes (
        id BIGSERIAL PRIMARY KEY,
        visitor_id TEXT NOT NULL,
        at TIMESTAMPTZ DEFAULT now()
    )
    """,
    "CREATE INDEX IF NOT EXISTS visitor_reaction_changes_visitor_at "
    "ON visitor_reaction_changes (visitor_id, at)",
    "ALTER TABLE visitor_reaction_changes ADD COLUMN IF NOT EXISTS trajectory_id TEXT",
    "CREATE INDEX IF NOT EXISTS visitor_reaction_changes_at "
    "ON visitor_reaction_changes (at)",
    "CREATE INDEX IF NOT EXISTS visitor_reaction_changes_trajectory_at "
    "ON visitor_reaction_changes (trajectory_id, at)",
    """
    CREATE TABLE IF NOT EXISTS visitor_reading_confirmations (
        trajectory_id TEXT NOT NULL,
        visitor_id TEXT NOT NULL,
        meaning TEXT NOT NULL,
        tone TEXT NOT NULL,
        at TIMESTAMPTZ DEFAULT now(),
        PRIMARY KEY (trajectory_id, visitor_id)
    )
    """,
)


@dataclass(frozen=True)
class ChangeOutcome:
    emojis: tuple[str, ...]
    changed: bool
    error: Literal["cap", "limit", "overloaded"] | None
    retry_after: int | None = None


@dataclass(frozen=True)
class ConfirmOutcome:
    changed: bool
    error: Literal["limit", "overloaded"] | None
    retry_after: int | None = None


async def ensure_reaction_tables() -> None:
    """Create the three reaction tables when they are missing."""
    async with engine.begin() as conn:
        for statement in _TABLES:
            await conn.execute(text(statement))


class ReactionStore:
    async def current(self, trajectory_id: str, visitor_id: str) -> tuple[str, ...]:
        async with _guarded():
            async with engine.connect() as conn:
                rows = await conn.execute(
                    text(
                        "SELECT emoji FROM visitor_reactions "
                        "WHERE trajectory_id = :t AND visitor_id = :v ORDER BY added_at, emoji"
                    ),
                    {"t": trajectory_id, "v": visitor_id},
                )
                return tuple(row[0] for row in rows)

    async def change(
        self, trajectory_id: str, visitor_id: str, emoji: str, action: Literal["add", "remove"]
    ) -> ChangeOutcome:
        """Read, apply the rules, check the limits and write in one transaction.

        An advisory lock on the visitor serializes all of that visitor's changes, so two
        clicks cannot both read the same set (lost update, a sixth reaction, two thumbs),
        and the hourly count cannot be passed by two requests that each saw 59. The lock
        wait is capped (StoreBusy). A no-op writes nothing and is never limited.
        """
        async with _guarded():
            async with engine.begin() as conn:
                await _lock_visitor(conn, visitor_id)
                rows = await conn.execute(
                    text(
                        "SELECT emoji FROM visitor_reactions "
                        "WHERE trajectory_id = :t AND visitor_id = :v ORDER BY added_at, emoji"
                    ),
                    {"t": trajectory_id, "v": visitor_id},
                )
                current = tuple(row[0] for row in rows)
                result = apply_change(current, emoji, action)
                if result.error is None and not result.changed:
                    return ChangeOutcome(result.emojis, False, None)
                answer_wait = await _answer_limit(conn, trajectory_id)
                if answer_wait is not None:
                    return ChangeOutcome(current, False, "limit", answer_wait)
                if await _overloaded(conn):
                    return ChangeOutcome(current, False, "overloaded")
                wait = await _hour_limit(conn, visitor_id)
                if wait is not None:
                    return ChangeOutcome(current, False, "limit", wait)
                if result.error is not None:
                    return ChangeOutcome(result.emojis, False, result.error)
                await conn.execute(
                    text(
                        "DELETE FROM visitor_reactions WHERE trajectory_id = :t AND visitor_id = :v "
                        "AND NOT (emoji = ANY(:keep))"
                    ),
                    {"t": trajectory_id, "v": visitor_id, "keep": list(result.emojis)},
                )
                for kept in result.emojis:
                    await conn.execute(
                        text(
                            "INSERT INTO visitor_reactions (trajectory_id, visitor_id, emoji) "
                            "VALUES (:t, :v, :e) ON CONFLICT DO NOTHING"
                        ),
                        {"t": trajectory_id, "v": visitor_id, "e": kept},
                    )
                await conn.execute(
                    text(
                        "INSERT INTO visitor_reaction_changes (visitor_id, trajectory_id) "
                        "VALUES (:v, :t)"
                    ),
                    {"v": visitor_id, "t": trajectory_id},
                )
                return ChangeOutcome(result.emojis, True, None)

    async def confirm(
        self, trajectory_id: str, visitor_id: str, meaning: str, tone: str
    ) -> ConfirmOutcome:
        """Upsert the confirmation under the visitor's lock and the shared limits.

        An unchanged meaning and tone writes nothing and is never limited; a new or
        changed one counts as one change.
        """
        async with _guarded():
            async with engine.begin() as conn:
                await _lock_visitor(conn, visitor_id)
                stored = (
                    await conn.execute(
                        text(
                            "SELECT meaning, tone FROM visitor_reading_confirmations "
                            "WHERE trajectory_id = :t AND visitor_id = :v"
                        ),
                        {"t": trajectory_id, "v": visitor_id},
                    )
                ).first()
                if stored is not None and tuple(stored) == (meaning, tone):
                    return ConfirmOutcome(False, None)
                answer_wait = await _answer_limit(conn, trajectory_id)
                if answer_wait is not None:
                    return ConfirmOutcome(False, "limit", answer_wait)
                if await _overloaded(conn):
                    return ConfirmOutcome(False, "overloaded")
                wait = await _hour_limit(conn, visitor_id)
                if wait is not None:
                    return ConfirmOutcome(False, "limit", wait)
                await conn.execute(
                    text(
                        "INSERT INTO visitor_reading_confirmations "
                        "(trajectory_id, visitor_id, meaning, tone) VALUES (:t, :v, :m, :tone) "
                        "ON CONFLICT (trajectory_id, visitor_id) DO UPDATE "
                        "SET meaning = EXCLUDED.meaning, tone = EXCLUDED.tone, at = now()"
                    ),
                    {"t": trajectory_id, "v": visitor_id, "m": meaning, "tone": tone},
                )
                await conn.execute(
                    text(
                        "INSERT INTO visitor_reaction_changes (visitor_id, trajectory_id) "
                        "VALUES (:v, :t)"
                    ),
                    {"v": visitor_id, "t": trajectory_id},
                )
                return ConfirmOutcome(True, None)

    async def tones(self, trajectory_id: str, visitor_id: str) -> tuple[str, ...]:
        async with _guarded():
            async with engine.connect() as conn:
                rows = await conn.execute(
                    text(
                        "SELECT tone FROM visitor_reading_confirmations "
                        "WHERE trajectory_id = :t AND visitor_id = :v"
                    ),
                    {"t": trajectory_id, "v": visitor_id},
                )
                return tuple(row[0] for row in rows)


store = ReactionStore()
