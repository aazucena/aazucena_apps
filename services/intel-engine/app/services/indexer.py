import os
import re
import glob
import json
import uuid
import base64
import hashlib
import fnmatch
import asyncio
import requests
from datetime import datetime, timezone
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy import text
from sqlalchemy import text as sa_text
from app.core.database import engine, AsyncSessionLocal, KnowledgeChunk
from app.services.embedder import Embedder, EmbeddingError, VECTOR_COLUMN_DIMENSIONS, get_embedder
from app.services.sources import classify_visibility, doc_title, doc_url
from app.services.sync_lock import sync_lock

GITHUB_REPO = os.getenv("GITHUB_REPO", "")
GITHUB_BRANCH = os.getenv("GITHUB_BRANCH", "main")
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")

LEGACY_EMBEDDING_MODEL = "voyage-3"  # every vector before the model column came from it

# Strapi creates knowledge_items with varchar(255) title, slug and source columns.
STRAPI_STRING_MAX = 255

_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=100)


async def is_current(session, *, source: str, content_hash: str, model_id: str) -> bool:
    """True when `source` is indexed at this hash by this model, with a visibility set."""
    result = await session.execute(
        text(
            "SELECT 1 FROM knowledge_items WHERE source = :source AND file_hash = :hash "
            "AND embedding_model = :model AND visibility IS NOT NULL LIMIT 1"
        ),
        {"source": source, "hash": content_hash, "model": model_id},
    )
    return result.first() is not None


async def write_source(
    session,
    *,
    source: str,
    type: str,
    title: str,
    url: str | None,
    visibility: str,
    text: str,
    content_hash: str,
    metadata: dict,
    embedder: Embedder,
) -> int:
    """Replace this model's rows for `source` with freshly embedded chunks.

    Embeds every chunk before touching the table, so a failed embedding leaves
    the old rows alone. Delete and insert share one transaction. Returns the
    number of chunks written. A title longer than the Strapi column is cut; a
    longer source is refused before anything is embedded, since it is the row's key.
    """
    if len(source) > STRAPI_STRING_MAX:
        raise ValueError(f"source is {len(source)} characters; the column holds {STRAPI_STRING_MAX}")
    title = title[:STRAPI_STRING_MAX]
    chunks = [c.strip() for c in _splitter.split_text(text) if c.strip()]
    vectors = await asyncio.to_thread(embedder.embed_documents, chunks) if chunks else []
    if len(vectors) != len(chunks) or any(len(v) != VECTOR_COLUMN_DIMENSIONS for v in vectors):
        raise EmbeddingError(
            f"{embedder.model_id} returned {len(vectors)} vectors for {len(chunks)} chunks, "
            f"or one that is not {VECTOR_COLUMN_DIMENSIONS} wide"
        )
    now = datetime.now(timezone.utc).replace(tzinfo=None)  # the columns are naive UTC
    try:
        await session.execute(
            sa_text("DELETE FROM knowledge_items WHERE source = :source AND embedding_model = :model"),
            {"source": source, "model": embedder.model_id},
        )
        # Other models' rows at a different hash hold old content; they rebuild on their next sync.
        await session.execute(
            sa_text("DELETE FROM knowledge_items WHERE source = :source AND embedding_model != :model "
                    "AND file_hash IS DISTINCT FROM :hash"),
            {"source": source, "model": embedder.model_id, "hash": content_hash},
        )
        stem = os.path.basename(source).lower().replace(".", "-")[: STRAPI_STRING_MAX - 9]
        for index, (content, vector) in enumerate(zip(chunks, vectors)):
            session.add(KnowledgeChunk(
                document_id=uuid.uuid4().hex[:24],
                title=title,
                slug=f"{stem}-{uuid.uuid4().hex[:8]}",
                content=content,
                source=source,
                embedding=vector,
                embedding_model=embedder.model_id,
                visibility=visibility,
                url=url,
                extra_metadata={**metadata, "chunk": index},
                type=type,
                file_hash=content_hash,
                locale="en",
                created_at=now,
                updated_at=now,
                published_at=now,
            ))
        await session.commit()
    except Exception:
        await session.rollback()
        raise
    return len(chunks)


class KnowledgeIndexer:
    def __init__(self):
        self._embedder: Embedder | None = None
        self.config_path = "intel.config.json"
        

    @property
    def embedder(self) -> Embedder:
        """Resolved on first use so importing this module never needs provider keys."""
        if self._embedder is None:
            self._embedder = get_embedder()
        return self._embedder

    def _load_config(self):
        """Loads indexing configuration from JSON."""
        if os.path.exists(self.config_path):
            with open(self.config_path, 'r') as f:
                return json.load(f).get("indexing", {})
        return {}

    def _generate_document_id(self) -> str:
        """Generates a Strapi-compatible document ID (24 chars)."""
        return uuid.uuid4().hex[:24]

    def _get_file_hash(self, file_path: str) -> str:
        """Computes MD5 hash of a file."""
        hasher = hashlib.md5()
        with open(file_path, 'rb') as f:
            buf = f.read()
            hasher.update(buf)
        return hasher.hexdigest()

    async def init_vector_store(self):
        """Ensures pgvector extension exists and injects the embedding column."""
        async with engine.begin() as conn:
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            
            await conn.execute(text("""
                CREATE TABLE IF NOT EXISTS knowledge_items (
                    id SERIAL PRIMARY KEY,
                    document_id VARCHAR(255),
                    title TEXT NOT NULL,
                    slug TEXT NOT NULL UNIQUE,
                    content TEXT NOT NULL,
                    source TEXT NOT NULL,
                    type TEXT DEFAULT 'docs',
                    metadata JSONB,
                    embedding vector(1024),
                    file_hash VARCHAR(64),
                    locale VARCHAR(255) DEFAULT 'en',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    published_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    created_by_id INTEGER,
                    updated_by_id INTEGER
                )
            """))
            
            # Ensure file_hash and embedding columns exist (Strapi may have created the table without them)
            try:
                await conn.execute(text("ALTER TABLE knowledge_items ADD COLUMN IF NOT EXISTS file_hash VARCHAR(64)"))
            except Exception:
                pass
            try:
                await conn.execute(text("ALTER TABLE knowledge_items ADD COLUMN IF NOT EXISTS embedding vector(1024)"))
            except Exception:
                pass

            for column in (
                "embedding_model VARCHAR(128)",
                "visibility VARCHAR(16)",
                "url TEXT",
            ):
                await conn.execute(text(f"ALTER TABLE knowledge_items ADD COLUMN IF NOT EXISTS {column}"))

            # Backfill without re-embedding: every earlier vector came from voyage-3.
            await conn.execute(
                text("UPDATE knowledge_items SET embedding_model = :model "
                     "WHERE embedding_model IS NULL AND embedding IS NOT NULL"),
                {"model": LEGACY_EMBEDDING_MODEL},
            )
            untagged = await conn.execute(text(
                "SELECT DISTINCT source FROM knowledge_items WHERE type = 'docs' AND visibility IS NULL"
            ))
            for (source,) in untagged.fetchall():
                await conn.execute(
                    text("UPDATE knowledge_items SET visibility = :visibility, url = :url "
                         "WHERE type = 'docs' AND visibility IS NULL AND source = :source"),
                    {"visibility": classify_visibility(source), "url": doc_url(source), "source": source},
                )

            # Relabel docs rows when the visibility rule changes, so a row indexed
            # as public under an older rule never stays public. SQL only; a no-op
            # when every label already matches.
            docs_sources = await conn.execute(
                text("SELECT DISTINCT source FROM knowledge_items WHERE type = 'docs'")
            )
            for (source,) in docs_sources.fetchall():
                await conn.execute(
                    text("UPDATE knowledge_items SET visibility = :visibility "
                         "WHERE type = 'docs' AND source = :source "
                         "AND visibility IS DISTINCT FROM :visibility"),
                    {"visibility": classify_visibility(source), "source": source},
                )

            # A column of another width is left alone: the embedders are
            # limited to VECTOR_COLUMN_DIMENSIONS, and truncating would drop the index.
            result = await conn.execute(text(
                "SELECT atttypmod FROM pg_attribute "
                "JOIN pg_class ON pg_attribute.attrelid = pg_class.oid "
                "WHERE relname = 'knowledge_items' AND attname = 'embedding'"
            ))
            row = result.fetchone()
            if row and row[0] != VECTOR_COLUMN_DIMENSIONS:
                print(
                    f"❌ [Vector Store] knowledge_items.embedding is vector({row[0]}) but the "
                    f"engine embeds {VECTOR_COLUMN_DIMENSIONS}-wide vectors. Nothing was changed; "
                    "migrate the column by hand."
                )

            print("✅ Vector Store: Initialized and persistent")

    @staticmethod
    def _glob_to_regex(pattern: str) -> re.Pattern:
        """Converts a glob pattern with ** support to a compiled regex."""
        escaped = re.escape(pattern)
        # /**/  surrounded by slashes → zero-or-more intermediate segments
        escaped = escaped.replace(r'/\*\*/', '/(.*/)?')
        # Remaining ** (at start/end without surrounding slashes)
        escaped = escaped.replace(r'\*\*', '.*')
        # Single * → one segment (no slashes)
        escaped = escaped.replace(r'\*', '[^/]*')
        return re.compile(f'^{escaped}$')

    async def index_github_docs(self, force: bool = False, embedder: Embedder | None = None):
        """Fetches docs from GitHub and indexes them directly in memory — no disk writes.

        Waits for any other docs sync to finish first.
        """
        async with sync_lock("docs"):
            return await self._index_github_docs(force=force, embedder=embedder)

    async def _index_github_docs(self, force: bool = False, embedder: Embedder | None = None):
        if not GITHUB_REPO:
            print("⚠️ [Indexer] GITHUB_REPO not set — skipping GitHub sync")
            return

        embedder = embedder or self.embedder
        config = self._load_config()
        include_patterns = config.get("include", ["docs/**/*.md"])
        exclude_patterns = config.get("exclude", [])
        compiled_includes = [self._glob_to_regex(p) for p in include_patterns]
        compiled_excludes = [self._glob_to_regex(p) for p in exclude_patterns]

        headers = {"Accept": "application/vnd.github.v3+json"}
        if GITHUB_TOKEN:
            headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"

        print(f"🌐 [Indexer] Fetching doc list from github.com/{GITHUB_REPO}@{GITHUB_BRANCH}...")

        tree_url = f"https://api.github.com/repos/{GITHUB_REPO}/git/trees/{GITHUB_BRANCH}?recursive=1"
        resp = await asyncio.to_thread(requests.get, tree_url, headers=headers, timeout=30)
        resp.raise_for_status()
        tree_data = resp.json()

        if tree_data.get("truncated"):
            print("⚠️ [Indexer] GitHub tree response was truncated — some files may be missed")

        doc_files = [
            item["path"] for item in tree_data.get("tree", [])
            if item["type"] == "blob"
            and any(p.match(item["path"]) for p in compiled_includes)
            and not any(p.match(item["path"]) for p in compiled_excludes)
        ]

        print(f"📄 [Indexer] {len(doc_files)} remote doc files found")
        print("🚀 [Indexer] BEGIN DIFFERENTIAL SYNC (GitHub in-memory)")

        current_sources = []
        total_indexed = 0
        total_skipped = 0

        async with AsyncSessionLocal() as session:
            for i, path in enumerate(doc_files):
                try:
                    current_sources.append(path)

                    content_url = f"https://api.github.com/repos/{GITHUB_REPO}/contents/{path}?ref={GITHUB_BRANCH}"
                    file_resp = await asyncio.to_thread(requests.get, content_url, headers=headers, timeout=10)

                    if not file_resp.ok:
                        resp_msg = ""
                        try:
                            resp_msg = file_resp.json().get("message", "")
                        except Exception:
                            resp_msg = file_resp.text[:80]
                        print(f"   └─ ⚠️ Skipped {path}: HTTP {file_resp.status_code} — {resp_msg}")
                        continue

                    resp_json = file_resp.json()
                    if "content" not in resp_json:
                        print(f"   └─ ⚠️ Skipped {path}: no 'content' key — {resp_json.get('message', resp_json.keys())}")
                        continue

                    file_content = base64.b64decode(resp_json["content"]).decode("utf-8")
                    content_hash = hashlib.md5(file_content.encode("utf-8")).hexdigest()

                    if not force and await is_current(
                        session, source=path, content_hash=content_hash, model_id=embedder.model_id
                    ):
                        total_skipped += 1
                        continue

                    print(f"📂 [{i+1}/{len(doc_files)}] Processing: {path}")

                    total_indexed += await write_source(
                        session,
                        source=path,
                        type="docs",
                        title=doc_title(file_content, path),
                        url=doc_url(path),
                        visibility=classify_visibility(path),
                        text=file_content,
                        content_hash=content_hash,
                        metadata={"source": path},
                        embedder=embedder,
                    )
                except Exception as e:
                    print(f"   └─ ❌ FAILED {path}: {type(e).__name__}: {e}")
                    await session.rollback()

            print("🧹 [Indexer] Cleaning up obsolete records...")
            if current_sources:
                await session.execute(
                    text("DELETE FROM knowledge_items WHERE type = 'docs' AND source != ALL(:sources)"),
                    {"sources": list(current_sources)}
                )
            else:
                await session.execute(text("DELETE FROM knowledge_items WHERE type = 'docs'"))
            await session.commit()

        print(f"🏁 GITHUB SYNC COMPLETE. Indexed: {total_indexed}, Skipped: {total_skipped}")

    async def index_docs_folder(self, docs_path: str, force: bool = False, embedder: Embedder | None = None):
        """Scans, chunks, and indexes files based on configuration.

        Waits for any other docs sync to finish first.
        """
        async with sync_lock("docs"):
            return await self._index_docs_folder(docs_path, force=force, embedder=embedder)

    async def _index_docs_folder(self, docs_path: str, force: bool = False, embedder: Embedder | None = None):
        embedder = embedder or self.embedder
        config = self._load_config()
        include_patterns = config.get("include", ["docs/**/*.md"])
        exclude_patterns = config.get("exclude", [])
        
        print(f"🚀 [Indexer] BEGIN DIFFERENTIAL SYNC: {docs_path}")
        
        # 1. Find all files matching the include patterns
        all_files = []
        for pattern in include_patterns:
            # Handle absolute/relative mapping
            search_pattern = os.path.join(docs_path, pattern)
            all_files.extend(glob.glob(search_pattern, recursive=True))

        # 2. Filter out excluded files
        valid_files = []
        for f in all_files:
            rel_path = os.path.relpath(f, docs_path)
            is_excluded = False
            for p in exclude_patterns:
                if fnmatch.fnmatch(rel_path, p) or fnmatch.fnmatch(f, p):
                    is_excluded = True
                    break
            if not is_excluded:
                valid_files.append(f)

        print(f"🔍 [Indexer] Found {len(valid_files)} valid files in scope.")
        
        current_sources = []
        total_indexed = 0
        total_skipped = 0

        async with AsyncSessionLocal() as session:
            for i, file_path in enumerate(valid_files):
                try:
                    rel_source = os.path.relpath(file_path, docs_path)
                    current_sources.append(rel_source)
                    file_hash = self._get_file_hash(file_path)

                    if not force and await is_current(
                        session, source=rel_source, content_hash=file_hash, model_id=embedder.model_id
                    ):
                        total_skipped += 1
                        continue

                    print(f"📂 [{i+1}/{len(valid_files)}] Processing: {rel_source}")

                    if file_path.endswith(".pdf"):
                        pages = await asyncio.to_thread(PyPDFLoader(file_path).load)
                        file_text = "\n\n".join(page.page_content for page in pages)
                    else:
                        file_text = await asyncio.to_thread(
                            lambda: open(file_path, encoding="utf-8").read()
                        )

                    total_indexed += await write_source(
                        session,
                        source=rel_source,
                        type="docs",
                        title=doc_title(file_text, rel_source),
                        url=doc_url(rel_source),
                        visibility=classify_visibility(rel_source),
                        text=file_text,
                        content_hash=file_hash,
                        metadata={"source": rel_source},
                        embedder=embedder,
                    )
                except Exception as e:
                    print(f"   └─ ❌ FAILED {file_path}: {e}")
                    await session.rollback()

            # 3. Cleanup: Remove entries for files no longer on disk or in scope
            print("🧹 [Indexer] Cleaning up obsolete records...")
            if current_sources:
                delete_stmt = text("DELETE FROM knowledge_items WHERE type = 'docs' AND source != ALL(:sources)")
                await session.execute(delete_stmt, {"sources": list(current_sources)})
            else:
                await session.execute(text("DELETE FROM knowledge_items WHERE type = 'docs'"))
            await session.commit()

        print(f"🏁 SYNC COMPLETE. Indexed: {total_indexed}, Skipped: {total_skipped}")

# Global Instance
indexer = KnowledgeIndexer()
