from fastapi import APIRouter, HTTPException

from app.api.schemas import ReactionChangeRequest, ReactionConfirmRequest, ReactionResponse
from app.core import reactions as rules
from app.core.rl_agent import rl_agent
from app.services.reaction_store import store

router = APIRouter()

CONFIRM_STEP_INDEX = 100  # keeps the confirm apart from the answer's own steps


def _check_token(trajectory_id: str, token: str) -> None:
    if rules.reaction_secret() is None:
        raise HTTPException(status_code=503, detail="reactions off")
    if not rules.verify(trajectory_id, token):
        raise HTTPException(status_code=403, detail="bad token")


@router.post("/reaction", response_model=ReactionResponse)
async def change_reaction(request: ReactionChangeRequest):
    """Add or remove one emoji reaction on an answer."""
    _check_token(request.trajectory_id, request.reaction_token)
    if not rules.is_valid_reaction(request.emoji):
        raise HTTPException(status_code=422, detail="bad emoji")

    current = await store.current(request.trajectory_id, request.visitor_id)
    result = rules.apply_change(current, request.emoji, request.action)
    tones = await store.tones(request.trajectory_id, request.visitor_id)

    if not result.changed and result.error is None:
        return {"emojis": list(current), "visitor_score": rules.visitor_score(current, tones)}
    if result.changed and await store.changes_last_hour(request.visitor_id) >= rules.MAX_CHANGES_PER_HOUR:
        raise HTTPException(status_code=429, detail="too many changes")
    if result.error == "cap":
        raise HTTPException(status_code=409, detail="cap")

    await store.apply(request.trajectory_id, request.visitor_id, result)
    score = rules.visitor_score(result.emojis, tones)
    rl_agent._send_visitor_reaction(
        request.trajectory_id, rules.hash_visitor(request.visitor_id),
        request.emoji, request.action, None, None, score,
    )
    return {"emojis": list(result.emojis), "visitor_score": score}


@router.post("/reaction/confirm", response_model=ReactionResponse)
async def confirm_reading(request: ReactionConfirmRequest):
    """Record what the visitor says the answer meant, and the tone of that reading."""
    _check_token(request.trajectory_id, request.reaction_token)
    await store.confirm(request.trajectory_id, request.visitor_id, request.meaning, request.tone)
    emojis = await store.current(request.trajectory_id, request.visitor_id)
    tones = await store.tones(request.trajectory_id, request.visitor_id)
    score = rules.visitor_score(emojis, tones)
    visitor_hash = rules.hash_visitor(request.visitor_id)
    rl_agent._send_visitor_reaction(
        request.trajectory_id, visitor_hash, None, "confirm", request.meaning, request.tone, score,
    )
    rl_agent._send_step(
        request.trajectory_id, CONFIRM_STEP_INDEX,
        {"visitor_hash": visitor_hash, "meaning": request.meaning, "tone": request.tone},
        "VISITOR_REACTION_CONFIRMED", score or 0.0, visitor_hash,
    )
    return {"emojis": list(emojis), "visitor_score": score}
