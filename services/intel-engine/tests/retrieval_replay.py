"""Replay a frozen retrieval fixture: texts and their vectors, no embedding API.

Fixture shape (built by scripts/build_retrieval_vectors.py):
  model_id, dimensions, built_at, baseline {hit_at_5, mrr},
  sources [{source, type, title, url, visibility, text}],
  vectors {sha256(chunk text): base64 float32},
  queries {sha256(question text): base64 float32}.

Queries are keyed by the hash of the question text, not its id, so the embedder
needs only the text it is asked about. Editing a committed question changes its
hash, and the replay then fails with a KeyError that names the rebuild script.
"""
import base64
import hashlib
import json
import struct
from pathlib import Path

from app.core.database import AsyncSessionLocal
from app.services.indexer import write_source

TESTS_DIR = Path(__file__).resolve().parent
FIXTURE_PATH = TESTS_DIR / "fixtures" / "retrieval_vectors.json"
QUESTIONS_PATH = TESTS_DIR / "fixtures" / "retrieval_questions.json"
NEGATIVES_PATH = TESTS_DIR / "fixtures" / "retrieval_negatives.json"
DIMENSIONS = 1024
REBUILD = "rebuild with scripts/build_retrieval_vectors.py"


def sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def query_key(question: str) -> str:
    return sha256(question)


def encode_vector(vector: list[float]) -> str:
    return base64.b64encode(struct.pack(f"<{len(vector)}f", *vector)).decode("ascii")


def decode_vector(data: str) -> list[float]:
    raw = base64.b64decode(data)
    return list(struct.unpack(f"<{len(raw) // 4}f", raw))


def unit_vector(index: int) -> list[float]:
    vector = [0.0] * DIMENSIONS
    vector[index] = 1.0
    return vector


def load_fixture(path: Path = FIXTURE_PATH) -> dict:
    return json.loads(Path(path).read_text())


def docs_questions(path: Path = QUESTIONS_PATH):
    """The committed questions that point at docs: filled in, and no Strapi expectation."""
    from app.services.retrieval_gate import STRAPI_PREFIX, load_questions

    return [
        q
        for q in load_questions(path, live=False)
        if not q.draft and not any(key.startswith(STRAPI_PREFIX) for key in q.expected)
    ]


def negative_questions(path: Path = NEGATIVES_PATH) -> list[tuple[str, str]]:
    """Questions the public docs do not answer, as (id, question); they calibrate the relevance floor."""
    items = json.loads(Path(path).read_text())["questions"]
    return [(item["id"], item["question"]) for item in items]


def twin_source(prefix: str, source: str) -> str:
    return f"{prefix}/{source}"


class ReplayEmbedder:
    def __init__(self, fixture: dict, model_id: str | None = None):
        self.model_id = model_id or fixture["model_id"]
        self.dimensions = fixture["dimensions"]
        self._vectors = fixture["vectors"]
        self._queries = fixture["queries"]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        out = []
        for text in texts:
            try:
                out.append(decode_vector(self._vectors[sha256(text)]))
            except KeyError:
                raise KeyError(f"chunk not in fixture: {REBUILD}") from None
        return out

    def embed_query(self, text: str) -> list[float]:
        try:
            return decode_vector(self._queries[query_key(text)])
        except KeyError:
            raise KeyError(f"question not in fixture: {REBUILD}") from None


async def seed(fixture: dict, embedder: ReplayEmbedder, sources: list[dict] | None = None) -> int:
    """Write sources (default: all in the fixture) through write_source; returns chunks written."""
    total = 0
    async with AsyncSessionLocal() as session:
        for src in sources if sources is not None else fixture["sources"]:
            total += await write_source(
                session,
                source=src["source"],
                type=src["type"],
                title=src["title"],
                url=src["url"],
                visibility=src["visibility"],
                text=src["text"],
                content_hash=sha256(src["text"]),
                metadata={"source": src["source"]},
                embedder=embedder,
            )
    return total
