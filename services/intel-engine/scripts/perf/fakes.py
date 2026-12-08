"""Offline stand-ins for the model, the retriever and the telemetry ingest.

Used by the pinned-output tests and by brain_timing.py. Nothing here touches
the network except a loopback HTTP server on 127.0.0.1.
"""

import asyncio
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGenerationChunk, ChatResult
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder

PINNED_ANSWER = "PINNED ANSWER: grounded reply."
INTENT_TEXT = '{"reasoning": "fake reasoning", "intent": "GENERAL_INFO"}'
VALIDATOR_TEXT = '{"unsupported": []}'
REWRITE_TEXT = "rewritten fake query"

FAKE_DOCS = [
    {
        "source": "strapi",
        "title": "Fake project one",
        "url": "https://example.test/one",
        "content": "Fake content about the first project.",
        "score": 0.9,
        "distance": 0.20,
    },
    {
        "source": "strapi",
        "title": "Fake project two",
        "url": "https://example.test/two",
        "content": "Fake content about the second project.",
        "score": 0.8,
        "distance": 0.35,
    },
]


class _FakeEmbedder:
    model_id = "fake-embedder"


class _DelayedFakeChat(GenericFakeChatModel):
    """GenericFakeChatModel with a per-call delay and a reply picked per call.

    The reply order is fixed for one request (intent, answer, validator) but is
    chosen from the prompt, not from a shared counter, so concurrent requests
    cannot swap each other's replies.
    """

    delay_s: float = 0.2
    answer: str = PINNED_ANSWER
    intent: str = INTENT_TEXT
    validator: str = VALIDATOR_TEXT
    validator_delay_s: float = 0.0  # extra wait on the truth check only
    seen: list = []  # (kind, messages) per call, for tests

    def _reply_for(self, messages: list[Any]) -> str:
        system = str(messages[0].content) if messages else ""
        if "Intent Analyst" in system:
            kind, reply = "intent", self.intent
        elif "Query Rewriter" in system:
            kind, reply = "rewrite", REWRITE_TEXT
        elif "hallucination checker" in system:
            kind, reply = "validate", self.validator
        else:
            kind, reply = "answer", self.answer
        self.seen.append((kind, list(messages)))
        return reply

    def _load(self, messages: list[Any]) -> None:
        # No await between this and the base class reading it, so it is atomic.
        self.messages = iter([AIMessage(content=self._reply_for(messages))])

    async def _agenerate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        await asyncio.sleep(self.delay_s)
        if self.validator_delay_s and "hallucination checker" in str(messages[0].content):
            await asyncio.sleep(self.validator_delay_s)
        self._load(messages)
        return super()._generate(messages, stop=stop, run_manager=None, **kwargs)

    async def _astream(self, messages, stop=None, run_manager=None, **kwargs):
        await asyncio.sleep(self.delay_s)
        self._load(messages)
        chunks: list[ChatGenerationChunk] = list(
            super()._stream(messages, stop=stop, run_manager=None, **kwargs)
        )
        for chunk in chunks:
            yield chunk


def make_fake_llm(delay_s: float = 0.2, answer: str = PINNED_ANSWER) -> BaseChatModel:
    """A fake chat model that waits delay_s per call and streams the answer in chunks."""
    return _DelayedFakeChat(messages=iter(()), delay_s=delay_s, answer=answer, seen=[])


def _fallback_prompt(_name: str, fallback_content: str, human_template: str = "{input}") -> ChatPromptTemplate:
    return ChatPromptTemplate.from_messages(
        [
            ("system", fallback_content),
            MessagesPlaceholder(variable_name="history"),
            ("human", human_template),
        ]
    )


def install_fakes(brain, retriever, delay_s: float, answer: str = PINNED_ANSWER, docs=None) -> None:
    """Point the brain at the fake model, the fake retriever and the built-in prompts.

    Sets attributes on the live objects; tests wrap them with monkeypatch so
    the originals come back.
    """

    async def fake_find_relevant_docs(query: str, *args: Any, **kwargs: Any):
        await asyncio.sleep(delay_s)
        return [dict(d) for d in (FAKE_DOCS if docs is None else docs)]

    brain._llm = make_fake_llm(delay_s, answer)
    brain._get_prompt = _fallback_prompt
    retriever.find_relevant_docs = fake_find_relevant_docs
    retriever._embedder = _FakeEmbedder()


def start_slow_ingest(delay_s: float) -> tuple[str, Callable[[], None]]:
    """Loopback HTTP server that answers every POST with 200 after delay_s.

    Returns (url, stop). stop.received lists the JSON bodies it got.
    """
    received: list[Any] = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:  # noqa: N802 - http.server API
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length)
            try:
                received.append(json.loads(raw))
            except ValueError:
                received.append(raw)
            time.sleep(delay_s)
            body = b'{"ok": true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    def stop() -> None:
        server.shutdown()
        server.server_close()

    stop.received = received  # type: ignore[attr-defined]
    return f"http://127.0.0.1:{server.server_address[1]}/api/ingest", stop
