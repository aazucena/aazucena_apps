from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Dict, Any, Literal

# Characters of model input one request may carry. Equals the portfolio's
# MAX_MESSAGE_CHARS (a test keeps them equal), so a valid visitor message is never refused.
MAX_QUERY_CHARS = 8_000
MAX_SCOPE_CHARS = 200

# --- Brain Schemas ---
class BrainQueryRequest(BaseModel):
    query: str = Field(..., max_length=MAX_QUERY_CHARS, example="What is the monorepo stack?")
    session_id: Optional[str] = Field(None, example="user-session-123")
    temperature: Optional[float] = Field(None, ge=0, le=2.0)
    stated_purpose: Optional[str] = Field(None, max_length=100)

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
_TRAJECTORY_PATTERN = r"^[A-Za-z0-9_]+$"

class ReactionChangeRequest(BaseModel):
    trajectory_id: str = Field(..., max_length=64, pattern=_TRAJECTORY_PATTERN)
    reaction_token: str = Field(..., max_length=128)
    visitor_id: str = Field(..., max_length=64)
    emoji: str = Field(..., max_length=32)
    action: Literal["add", "remove"]

class ReactionConfirmRequest(BaseModel):
    trajectory_id: str = Field(..., max_length=64, pattern=_TRAJECTORY_PATTERN)
    reaction_token: str = Field(..., max_length=128)
    visitor_id: str = Field(..., max_length=64)
    meaning: str = Field(..., min_length=1, max_length=100, pattern=r"^[^\r\n]+$")
    tone: Literal["positive", "neutral", "negative"]

class ReactionResponse(BaseModel):
    emojis: List[str]
    visitor_score: Optional[float] = None
