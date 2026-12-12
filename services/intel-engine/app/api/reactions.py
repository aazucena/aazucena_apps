import logging
import uuid

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute, APIRouter

from app.api import deps
from app.api.schemas import ReactionChangeRequest, ReactionCode, ReactionConfirmRequest, ReactionResponse
from app.api.schemas import ReactionError as ReactionErrorBody
from app.core import reactions as rules
from app.core.rl_agent import rl_agent
from app.services.reaction_store import StoreBusy, StoreUnavailable, store

logger = logging.getLogger(__name__)

MAX_BODY_BYTES = 2048
CONFIRM_STEP_INDEX = 100  # keeps the confirm apart from the answer's own steps


def confirm_session_id(visitor_hash: str) -> str:
    """A stable UUID for the visitor: the analytics ingest takes only a UUID session id."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"rin-visitor:{visitor_hash}"))

# error code -> (status, fixed detail, fixed headers). Nothing the visitor sent is echoed.
ERRORS: dict[ReactionCode, tuple[int, str, dict[str, str]]] = {
    ReactionCode.BAD_KEY: (401, "missing or wrong API key", {}),
    ReactionCode.BAD_TOKEN: (403, "token does not match this answer", {}),
    ReactionCode.ANSWER_CLOSED: (410, "answer closed to reactions", {}),
    ReactionCode.TOO_LARGE: (413, "request body too large", {}),
    ReactionCode.NOT_JSON: (415, "content type must be application/json", {}),
    ReactionCode.BAD_INPUT: (422, "request not valid", {}),
    ReactionCode.CAP: (409, "reaction limit for this answer reached", {}),
    ReactionCode.TOO_MANY_CHANGES: (429, "too many changes, try later", {}),
    ReactionCode.OVERLOADED: (503, "reactions busy, try later", {"Retry-After": "60"}),
    ReactionCode.REACTIONS_OFF: (503, "reactions are off", {}),
    ReactionCode.STORE_UNAVAILABLE: (503, "store unavailable, try later", {"Retry-After": "30"}),
    ReactionCode.STORE_BUSY: (503, "store busy, try again", {"Retry-After": "2"}),
    ReactionCode.INTERNAL: (500, "internal error", {}),
}


ERROR_RESPONSES = {
    status: {"model": ReactionErrorBody}
    for status in (401, 403, 409, 410, 413, 415, 422, 429, 500, 503)
}


class ReactionError(Exception):
    def __init__(self, code: ReactionCode, retry_after: int | None = None):
        super().__init__(code)
        self.code = code
        self.retry_after = retry_after


def _error_response(code: ReactionCode, retry_after: int | None = None) -> JSONResponse:
    status, detail, headers = ERRORS[code]
    headers = dict(headers)
    if retry_after is not None:
        headers["Retry-After"] = str(retry_after)
    return JSONResponse({"error": code.value, "detail": detail}, status_code=status, headers=headers)


async def _read_capped(request: Request) -> None:
    """413/415 before any parsing; the body is read with a cap and cached for FastAPI."""
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type != "application/json":
        raise ReactionError(ReactionCode.NOT_JSON)
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise ReactionError(ReactionCode.TOO_LARGE)
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_BODY_BYTES:
            raise ReactionError(ReactionCode.TOO_LARGE)
    request._body = bytes(body)


class ReactionRoute(APIRoute):
    """Gives every route on this router the one error body, and checks in the agreed order."""

    def get_route_handler(self):
        original = super().get_route_handler()

        async def handler(request: Request):
            try:
                await _read_capped(request)
                if not deps.api_key_ok(request.headers.get("x-api-key")):
                    raise ReactionError(ReactionCode.BAD_KEY)
                if rules.reaction_secret() is None:
                    raise ReactionError(ReactionCode.REACTIONS_OFF)
                return await original(request)
            except ReactionError as exc:
                return _error_response(exc.code, exc.retry_after)
            except RequestValidationError:
                return _error_response(ReactionCode.BAD_INPUT)
            except StoreBusy:
                return _error_response(ReactionCode.STORE_BUSY)
            except StoreUnavailable:
                return _error_response(ReactionCode.STORE_UNAVAILABLE)
            except HTTPException as exc:
                return _error_response(
                    ReactionCode.BAD_KEY if exc.status_code == 401 else ReactionCode.INTERNAL
                )
            except Exception as exc:  # exception text can carry visitor ids: log the type only
                logger.error("reaction route failed: %s", type(exc).__name__)
                return _error_response(ReactionCode.INTERNAL)

        return handler


router = APIRouter(route_class=ReactionRoute)


def _check_token(trajectory_id: str, token: str) -> None:
    state = rules.check_token(trajectory_id, token)
    if state == "bad":
        raise ReactionError(ReactionCode.BAD_TOKEN)
    if state == "expired":
        raise ReactionError(ReactionCode.ANSWER_CLOSED)


def _refuse(error: str | None, retry_after: int | None) -> None:
    if error == "limit":
        raise ReactionError(ReactionCode.TOO_MANY_CHANGES, retry_after)
    if error == "overloaded":
        raise ReactionError(ReactionCode.OVERLOADED)
    if error == "cap":
        raise ReactionError(ReactionCode.CAP)


@router.post("/reaction", response_model=ReactionResponse, responses=ERROR_RESPONSES)
async def change_reaction(request: ReactionChangeRequest):
    """Add or remove one emoji reaction on an answer."""
    if not rules.is_valid_reaction(request.emoji):
        raise ReactionError(ReactionCode.BAD_INPUT)
    _check_token(request.trajectory_id, request.reaction_token)

    outcome = await store.change(
        request.trajectory_id, request.visitor_id, request.emoji, request.action
    )
    _refuse(outcome.error, outcome.retry_after)
    tones = await store.tones(request.trajectory_id, request.visitor_id)
    score = rules.visitor_score(outcome.emojis, tones)
    if outcome.changed:
        rl_agent._send_visitor_reaction(
            request.trajectory_id, rules.hash_visitor(request.visitor_id),
            request.emoji, request.action, None, None, score,
        )
    return {"emojis": list(outcome.emojis), "visitor_score": score}


@router.post("/reaction/confirm", response_model=ReactionResponse, responses=ERROR_RESPONSES)
async def confirm_reading(request: ReactionConfirmRequest):
    """Record what the visitor says the answer meant, and the tone of that reading."""
    _check_token(request.trajectory_id, request.reaction_token)
    outcome = await store.confirm(
        request.trajectory_id, request.visitor_id, request.meaning, request.tone
    )
    _refuse(outcome.error, outcome.retry_after)
    emojis = await store.current(request.trajectory_id, request.visitor_id)
    tones = await store.tones(request.trajectory_id, request.visitor_id)
    score = rules.visitor_score(emojis, tones)
    if outcome.changed:
        visitor_hash = rules.hash_visitor(request.visitor_id)
        rl_agent._send_visitor_reaction(
            request.trajectory_id, visitor_hash, None, "confirm", request.meaning, request.tone, score,
        )
        rl_agent._send_step(
            request.trajectory_id, CONFIRM_STEP_INDEX,
            {"visitor_hash": visitor_hash, "meaning": request.meaning, "tone": request.tone},
            # Reward 0: the visitor's score travels in the visitor_reaction row, and R stays
            # the answer's own total.
            "VISITOR_REACTION_CONFIRMED", 0.0, confirm_session_id(visitor_hash),
        )
    return {"emojis": list(emojis), "visitor_score": score}
