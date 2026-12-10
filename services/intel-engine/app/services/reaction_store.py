"""Postgres store for visitor reactions and reading confirmations."""

from sqlalchemy import text

from app.core.database import engine
from dataclasses import dataclass
from typing import Literal

from app.core.reactions import MAX_CHANGES_PER_HOUR, apply_change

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
    error: Literal["cap", "limit"] | None


@dataclass(frozen=True)
class ConfirmOutcome:
    changed: bool
    error: Literal["limit"] | None


async def ensure_reaction_tables() -> None:
    """Create the three reaction tables when they are missing."""
    async with engine.begin() as conn:
        for statement in _TABLES:
            await conn.execute(text(statement))


class ReactionStore:
    async def current(self, trajectory_id: str, visitor_id: str) -> tuple[str, ...]:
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
        """Read, apply the rules, check the limit and write in one transaction.

        An advisory lock on the visitor serializes all of that visitor's changes, so two
        clicks cannot both read the same set (lost update, a sixth reaction, two thumbs),
        and the hourly count cannot be passed by two requests that each saw 59.
        """
        async with engine.begin() as conn:
            await conn.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:v, 0))"), {"v": visitor_id}
            )
            rows = await conn.execute(
                text(
                    "SELECT emoji FROM visitor_reactions "
                    "WHERE trajectory_id = :t AND visitor_id = :v ORDER BY added_at, emoji"
                ),
                {"t": trajectory_id, "v": visitor_id},
            )
            current = tuple(row[0] for row in rows)
            result = apply_change(current, emoji, action)
            if result.error is not None or not result.changed:
                return ChangeOutcome(result.emojis, False, result.error)
            count = await conn.execute(
                text(
                    "SELECT count(*) FROM visitor_reaction_changes "
                    "WHERE visitor_id = :v AND at > now() - interval '1 hour'"
                ),
                {"v": visitor_id},
            )
            if int(count.scalar_one()) >= MAX_CHANGES_PER_HOUR:
                return ChangeOutcome(current, False, "limit")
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
                text("INSERT INTO visitor_reaction_changes (visitor_id) VALUES (:v)"),
                {"v": visitor_id},
            )
            return ChangeOutcome(result.emojis, True, None)

    async def confirm(
        self, trajectory_id: str, visitor_id: str, meaning: str, tone: str
    ) -> ConfirmOutcome:
        """Upsert the confirmation under the visitor's lock and the shared hourly limit.

        An unchanged meaning and tone writes nothing and is never limited; a new or
        changed one counts as one change.
        """
        async with engine.begin() as conn:
            await conn.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:v, 0))"), {"v": visitor_id}
            )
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
            count = await conn.execute(
                text(
                    "SELECT count(*) FROM visitor_reaction_changes "
                    "WHERE visitor_id = :v AND at > now() - interval '1 hour'"
                ),
                {"v": visitor_id},
            )
            if int(count.scalar_one()) >= MAX_CHANGES_PER_HOUR:
                return ConfirmOutcome(False, "limit")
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
                text("INSERT INTO visitor_reaction_changes (visitor_id) VALUES (:v)"),
                {"v": visitor_id},
            )
            return ConfirmOutcome(True, None)

    async def tones(self, trajectory_id: str, visitor_id: str) -> tuple[str, ...]:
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
