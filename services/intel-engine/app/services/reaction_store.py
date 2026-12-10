"""Postgres store for visitor reactions and reading confirmations."""

from sqlalchemy import text

from app.core.database import engine
from app.core.reactions import ChangeResult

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

    async def changes_last_hour(self, visitor_id: str) -> int:
        async with engine.connect() as conn:
            result = await conn.execute(
                text(
                    "SELECT count(*) FROM visitor_reaction_changes "
                    "WHERE visitor_id = :v AND at > now() - interval '1 hour'"
                ),
                {"v": visitor_id},
            )
            return int(result.scalar_one())

    async def apply(self, trajectory_id: str, visitor_id: str, result: ChangeResult) -> None:
        """Replace the visitor's set in one transaction; log a change only when one happened."""
        if not result.changed:
            return
        keep = list(result.emojis)
        async with engine.begin() as conn:
            delete = text(
                "DELETE FROM visitor_reactions WHERE trajectory_id = :t AND visitor_id = :v "
                "AND NOT (emoji = ANY(:keep))"
            )
            await conn.execute(delete, {"t": trajectory_id, "v": visitor_id, "keep": keep})
            for emoji in keep:
                await conn.execute(
                    text(
                        "INSERT INTO visitor_reactions (trajectory_id, visitor_id, emoji) "
                        "VALUES (:t, :v, :e) ON CONFLICT DO NOTHING"
                    ),
                    {"t": trajectory_id, "v": visitor_id, "e": emoji},
                )
            await conn.execute(
                text("INSERT INTO visitor_reaction_changes (visitor_id) VALUES (:v)"),
                {"v": visitor_id},
            )

    async def confirm(self, trajectory_id: str, visitor_id: str, meaning: str, tone: str) -> None:
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO visitor_reading_confirmations "
                    "(trajectory_id, visitor_id, meaning, tone) VALUES (:t, :v, :m, :tone) "
                    "ON CONFLICT (trajectory_id, visitor_id) DO UPDATE "
                    "SET meaning = EXCLUDED.meaning, tone = EXCLUDED.tone, at = now()"
                ),
                {"t": trajectory_id, "v": visitor_id, "m": meaning, "tone": tone},
            )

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
