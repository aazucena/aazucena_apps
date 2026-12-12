from enum import Enum

from pydantic import BaseModel, Field, ValidationError, ValidatorFunctionWrapHandler, field_validator
from typing import Optional, List, Dict, Any, Literal

from app.core.reaction_reading import clean_meaning, has_hidden_characters
from app.core.reactions import is_valid_reaction

# Characters of model input one request may carry. Equals the portfolio's
# MAX_MESSAGE_CHARS (a test keeps them equal), so a valid visitor message is never refused.
MAX_QUERY_CHARS = 8_000
MAX_SCOPE_CHARS = 200

_TRAJECTORY_PATTERN = r"^[A-Za-z0-9_]+$"
_VISITOR_PATTERN = r"^[A-Za-z0-9_-]+$"
_has_hidden_characters = has_hidden_characters


# --- Brain Schemas ---
MAX_EXCERPT_CHARS = 500


class ReactionContext(BaseModel):
    """The visitor's unread reactions on Rin's previous answer, for Rin to read back."""

    trajectory_id: str = Field(..., max_length=64, pattern=_TRAJECTORY_PATTERN)
    reaction_token: str = Field(..., max_length=128)
    emojis: List[str] = Field(..., min_length=1, max_length=5)
    answer_excerpt: str = Field(..., max_length=MAX_EXCERPT_CHARS)

    @field_validator("reaction_token")
    @classmethod
    def _token_is_plain(cls, v: str) -> str:
        if _has_hidden_characters(v):
            raise ValueError("control characters are not allowed")
        return v

    @field_validator("emojis")
    @classmethod
    def _keep_the_reactions(cls, v: List[str]) -> List[str]:
        # An emoji the rule refuses is dropped, not the turn; none left drops the reaction.
        kept = [e for e in v if is_valid_reaction(e)]
        if not kept:
            raise ValueError("no item is one emoji")
        return kept


class BrainQueryRequest(BaseModel):
    query: str = Field(..., max_length=MAX_QUERY_CHARS, example="What is the monorepo stack?")
    session_id: Optional[str] = Field(None, example="user-session-123")
    temperature: Optional[float] = Field(None, ge=0, le=2.0)
    stated_purpose: Optional[str] = Field(None, max_length=100)
    reaction: Optional[ReactionContext] = None
    context: Literal["worded", "emoji_only"] = "worded"
    reading_settled: bool = False

    @field_validator("reaction", mode="wrap")
    @classmethod
    def _drop_a_bad_reaction(cls, value: Any, handler: ValidatorFunctionWrapHandler) -> Optional[ReactionContext]:
        # A reaction problem never refuses the turn: a stale or odd page still gets its
        # answer on the brain path, only without the reading (same as a bad token).
        try:
            return handler(value)
        except ValidationError:
            return None

    @field_validator("stated_purpose")
    @classmethod
    def _single_line(cls, value):
        if value is not None and ("\n" in value or "\r" in value):
            raise ValueError("stated_purpose must be a single line")
        return value

class BrainResponse(BaseModel):
    trajectory_id: str
    intent: str
    response: str

class BrainSyncResponse(BaseModel):
    status: str
    urls: Dict[str, str]

class SummarizeRequest(BaseModel):
    text: str = Field(..., max_length=MAX_QUERY_CHARS)
    scope: Optional[str] = Field("concise technical title", max_length=MAX_SCOPE_CHARS)

class SummarizeResponse(BaseModel):
    title: str

# --- Knowledge Schemas ---
class KnowledgeSearchRequest(BaseModel):
    query: str = Field(..., max_length=MAX_QUERY_CHARS, example="Astro deployment")
    limit: int = Field(3, ge=1, le=10)

class KnowledgeSyncResponse(BaseModel):
    status: str
    target: str

# --- Lab/Simulation Schemas ---
class SimulationRequest(BaseModel):
    steps: int = Field(20, ge=1, le=100)
    env: Optional[str] = "GridWorld-Sim"


# --- Reaction Schemas ---


class ReactionChangeRequest(BaseModel):
    trajectory_id: str = Field(..., max_length=64, pattern=_TRAJECTORY_PATTERN)
    reaction_token: str = Field(..., max_length=128)

    @field_validator("reaction_token")
    @classmethod
    def _token_is_plain(cls, v: str) -> str:
        if _has_hidden_characters(v):
            raise ValueError("control characters are not allowed")
        return v
    visitor_id: str = Field(..., min_length=1, max_length=64, pattern=_VISITOR_PATTERN)
    emoji: str = Field(..., max_length=32)
    action: Literal["add", "remove"]

class ReactionConfirmRequest(BaseModel):
    trajectory_id: str = Field(..., max_length=64, pattern=_TRAJECTORY_PATTERN)
    reaction_token: str = Field(..., max_length=128)

    @field_validator("reaction_token")
    @classmethod
    def _token_is_plain(cls, v: str) -> str:
        if _has_hidden_characters(v):
            raise ValueError("control characters are not allowed")
        return v
    visitor_id: str = Field(..., min_length=1, max_length=64, pattern=_VISITOR_PATTERN)
    meaning: str = Field(..., min_length=1, max_length=100)
    tone: Literal["positive", "neutral", "negative"]

    @field_validator("meaning")
    @classmethod
    def _meaning_is_one_plain_line(cls, v: str) -> str:
        cleaned = clean_meaning(v)
        if cleaned is None:
            raise ValueError("meaning must be one plain line")
        return cleaned

class ReactionResponse(BaseModel):
    emojis: List[str]
    visitor_score: Optional[float] = None


class ReactionCode(str, Enum):
    """The public error codes of the reaction routes; the one place they are defined."""

    BAD_KEY = "BAD_KEY"
    BAD_TOKEN = "BAD_TOKEN"
    ANSWER_CLOSED = "ANSWER_CLOSED"
    TOO_LARGE = "TOO_LARGE"
    NOT_JSON = "NOT_JSON"
    BAD_INPUT = "BAD_INPUT"
    CAP = "CAP"
    TOO_MANY_CHANGES = "TOO_MANY_CHANGES"
    OVERLOADED = "OVERLOADED"
    REACTIONS_OFF = "REACTIONS_OFF"
    STORE_UNAVAILABLE = "STORE_UNAVAILABLE"
    STORE_BUSY = "STORE_BUSY"
    INTERNAL = "INTERNAL"


class ReactionError(BaseModel):
    """The one body every reaction-route error has; `error` is a stable code."""

    error: ReactionCode
    detail: str
