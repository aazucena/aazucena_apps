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
from datetime import datetime
from langchain_community.document_loaders import TextLoader, PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy import text, select
from app.core.database import engine, AsyncSessionLocal, KnowledgeChunk
from app.services.embedder import Embedder, VECTOR_COLUMN_DIMENSIONS, get_embedder

GITHUB_REPO = os.getenv("GITHUB_REPO", "")
GITHUB_BRANCH = os.getenv("GITHUB_BRANCH", "main")
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")

class KnowledgeIndexer:
    def __init__(self):
        self._embedder: Embedder | None = None
        self.config_path = "intel.config.json"
        
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=100
        )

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

    async def index_github_docs(self, force: bool = False):
        """Fetches docs from GitHub and indexes them directly in memory — no disk writes."""
        if not GITHUB_REPO:
            print("⚠️ [Indexer] GITHUB_REPO not set — skipping GitHub sync")
            return

        from langchain_core.documents import Document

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

                    if not force:
                        stmt = select(KnowledgeChunk).where(
                            KnowledgeChunk.source == path,
                            KnowledgeChunk.file_hash == content_hash
                        ).limit(1)
                        result = await session.execute(stmt)
                        if result.scalars().first():
                            total_skipped += 1
                            continue

                    print(f"📂 [{i+1}/{len(doc_files)}] Processing: {path}")

                    await session.execute(
                        text("DELETE FROM knowledge_items WHERE source = :source"),
                        {"source": path}
                    )

                    doc = Document(page_content=file_content, metadata={"source": path})
                    chunks = self.text_splitter.split_documents([doc])
                    filename = os.path.basename(path)

                    kept = [(j, c) for j, c in enumerate(chunks) if c.page_content.strip()]
                    vectors = await asyncio.to_thread(
                        self.embedder.embed_documents,
                        [c.page_content.strip() for _, c in kept],
                    )
                    for (j, chunk), vector in zip(kept, vectors):
                        content = chunk.page_content.strip()
                        session.add(KnowledgeChunk(
                            document_id=self._generate_document_id(),
                            title=f"{filename} - Part {j+1}",
                            slug=f"{filename.lower().replace('.', '-')}-{uuid.uuid4().hex[:6]}",
                            content=content,
                            source=path,
                            embedding=vector,
                            extra_metadata=chunk.metadata,
                            type="docs",
                            file_hash=content_hash,
                            locale="en",
                            created_at=datetime.utcnow(),
                            updated_at=datetime.utcnow(),
                            published_at=datetime.utcnow()
                        ))
                        total_indexed += 1

                    await session.commit()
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

    async def index_docs_folder(self, docs_path: str, force: bool = False):
        """Scans, chunks, and indexes files based on configuration."""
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

                    # Check if already indexed with same hash
                    if not force:
                        stmt = select(KnowledgeChunk).where(
                            KnowledgeChunk.source == rel_source,
                            KnowledgeChunk.file_hash == file_hash
                        ).limit(1)
                        result = await session.execute(stmt)
                        existing = result.scalars().first()
                        if existing:
                            total_skipped += 1
                            continue

                    print(f"📂 [{i+1}/{len(valid_files)}] Processing: {rel_source}")
                    
                    # Clear old chunks for THIS file if re-indexing
                    await session.execute(
                        text("DELETE FROM knowledge_items WHERE source = :source"),
                        {"source": rel_source}
                    )

                    # Load document
                    if file_path.endswith(".pdf"):
                        loader = PyPDFLoader(file_path)
                    else:
                        loader = TextLoader(file_path, encoding='utf-8')
                        
                    chunks = self.text_splitter.split_documents(loader.load())
                    
                    filename = os.path.basename(file_path)
                    kept = [(j, c) for j, c in enumerate(chunks) if c.page_content.strip()]
                    vectors = await asyncio.to_thread(
                        self.embedder.embed_documents,
                        [c.page_content.strip() for _, c in kept],
                    )
                    for (j, chunk), vector in zip(kept, vectors):
                        content = chunk.page_content.strip()

                        new_chunk = KnowledgeChunk(
                            document_id=self._generate_document_id(),
                            title=f"{filename} - Part {j+1}",
                            slug=f"{filename.lower().replace('.', '-')}-{uuid.uuid4().hex[:6]}",
                            content=content,
                            source=rel_source,
                            embedding=vector,
                            extra_metadata=chunk.metadata,
                            type="docs",
                            file_hash=file_hash,
                            locale="en",
                            created_at=datetime.utcnow(),
                            updated_at=datetime.utcnow(),
                            published_at=datetime.utcnow()
                        )
                        session.add(new_chunk)
                        total_indexed += 1
                    
                    await session.commit()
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
