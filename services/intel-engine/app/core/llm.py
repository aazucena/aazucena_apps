"""The engine's own chat model, reached through the Vercel AI Gateway.

The gateway is only a client here: langchain-openai speaks its OpenAI-compatible
API (POST /chat/completions), and the provider stays whatever ENGINE_CHAT_MODEL
names (anthropic/..., moonshotai/..., alibaba/...). The key comes from
AI_GATEWAY_API_KEY and is read when the model is built, so importing the engine
never needs it.
"""

import os

from langchain_core.language_models import BaseChatModel
from langchain_openai import ChatOpenAI

GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1"
DEFAULT_ENGINE_CHAT_MODEL = "anthropic/claude-haiku-5.5"


def engine_chat_model_id() -> str:
    return os.getenv("ENGINE_CHAT_MODEL") or DEFAULT_ENGINE_CHAT_MODEL


def get_chat_model(temperature: float | None = None, model: str | None = None, **kwargs) -> BaseChatModel:
    return ChatOpenAI(
        base_url=GATEWAY_BASE_URL,
        api_key=os.getenv("AI_GATEWAY_API_KEY"),
        model=model or engine_chat_model_id(),
        temperature=temperature,
        **kwargs,
    )
