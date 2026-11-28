# Retrieval and Models: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** intel-engine finds and cites the right passages from the repo docs and the public Strapi content, and Rin names and links its sources:

- Every vector is tagged with the model that made it.
- Embedding sits behind one interface, so the Voyage → Qwen switch is decided by a measured comparison, not made blind.
- Kimi and Qwen join Claude in the chat model catalogue.

**Architecture:**

- **Embedding.** `app/services/embedder.py` puts Voyage and the Vercel AI Gateway behind one `Embedder` interface. `EMBEDDER` picks one, and it stays `voyage` until the comparison gate passes.
- **The `knowledge_items` table** gains `embedding_model`, `visibility` and `url`. Search reads only rows from the current model, and Rin sees only `public` rows.
- **Strapi content** comes from a new portfolio endpoint that applies the site's own listing rules (the same `@aazucena/api` calls the pages use). intel-engine fetches it and indexes it like the docs.
- **Comparison gate.** It scores both models on a committed question set (hit@5, MRR) and prints the decision rule's verdict. It runs live only on the owner's go.
- **intel-engine's own LLM calls** move from LangChain Anthropic to the gateway's OpenAI-compatible endpoint.

**Tech Stack:** Python 3.13 (FastAPI, SQLAlchemy async, pgvector, httpx, LangChain/LangGraph, `langchain-openai` against the gateway), Postgres 16 with pgvector 0.8.1 for the tests, Astro 7 (portfolio endpoint), TypeScript (`@aazucena/constants`), vitest and pytest.

**Spec:** `docs/features/retrieval-and-models.md` (approach C, the comparison gate, and the owner decisions and calls at its end).

## Global Constraints

- **Python.**
  - Python 3.13 for intel-engine: `FROM python:3.13-slim`, CircleCI `cimg/python:3.13`, `.venv-tests` built with `uv venv -p 3.13`.
  - If a pinned package has no 3.13 support, use 3.12 everywhere and ledger it.
- **Pinned dependencies.** Every dependency is pinned exactly. `requirements.in` lists the top-level packages, and `requirements.txt` is compiled from it with `uv pip compile requirements.in -o requirements.txt --python-version 3.13`. Railway installs `requirements.txt`. The same applies to `requirements-dev.txt`.
- **Embeddings.**
  - `EMBEDDER` is `voyage` (the default until the gate passes) or `gateway`. `EMBEDDING_MODEL` (gateway only) defaults to `alibaba/qwen3-embedding-0.6b`.
  - Known widths: `voyage-3` 1024, `alibaba/qwen3-embedding-0.6b` 1024, `alibaba/qwen3-embedding-4b` 2560, `alibaba/qwen3-embedding-8b` 4096.
  - The column stays `vector(1024)`. A wider model is refused, never migrated or truncated, in this plan.
- **Gateway.**
  - Base URL `https://ai-gateway.vercel.sh/v1`, key from `AI_GATEWAY_API_KEY`.
  - Embeddings go to `POST /embeddings` and chat to `POST /chat/completions`.
  - Qwen query prefix, documents raw: `Instruct: Given a question, retrieve documentation or portfolio passages that answer it\nQuery: `.
- **intel-engine chat model:** `ENGINE_CHAT_MODEL`, default `anthropic/claude-haiku-5.5` (the catalogue's fast model).
- **Catalogue additions** (prices USD per 1M tokens, read from `https://ai-gateway.vercel.sh/v1/models` on 2026-11-28):
  - `moonshotai/kimi-k3.1-pro`, "Kimi K3.1 Pro", role `default`, in 2.0, out 10.0
  - `alibaba/qwen3.8-flash`, "Qwen 3.8 Flash", role `fast`, in 0.15, out 0.47
  - Legacy price `alibaba/qwen3-embedding-0.6b`: in 0.01, out 0
  - `DEFAULT_CHAT_MODEL` stays `anthropic/claude-sonnet-5.5`.
- **Visibility.** A doc is `internal` when its path is under `docs/incidents/` or `docs/audits/`, is `SECURITY.md`, or has a path segment `security` (case-insensitive). Every other doc and every Strapi entry is `public`. Rin's search returns `public` rows only.
- **Doc links:** `https://github.com/{GITHUB_REPO}/blob/main/{path}`.
- **Public Strapi entries only:**
  - **Projects:** `getProjects('listed')`, linked to `/projects/{slug}`.
  - **Posts:** `getPosts()` without `status === 'Planned'`; the link is `post.url` (`/blog/{slug}`, or the external URL).
  - **Services:** `enable !== false`, linked to `/#services`.
  - **Experiences:** `/experiences/{slug}`.
  - **About:** `/about`.
  - An entry with no public page is not indexed.
- **No live calls.** No live Voyage, gateway or GitHub calls in tests: mock HTTP, and use fakes for the embedders. A live gate run or re-index happens only on the owner's go.
- **Secrets:** `AI_GATEWAY_API_KEY`, `VOYAGE_API_KEY` and `INTEL_ENGINE_API_KEY` come from the environment, never the repo.
- **Repo rules:**
  - One concern per commit, staging explicit paths. Emoji subjects under 100 characters.
  - No AI attribution. Never push.
  - Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`.
  - A change to `@aazucena/constants` gets a changeset (minor).
  - After any route change, run `export_openapi.py` and commit `openapi.json` with it.

## Review Focus

1. **A re-index fails partway through a file** (the gateway errors on chunk 30 of 80). That file's existing rows for the current model stay intact. Delete and insert for one source happen in one transaction, so no file is left half-embedded. Task 3 tests this.
2. **Search during the cutover, when rows from both models exist.** Results come only from the current model. With no rows for the current model, the result is an empty list, never the other model's rows. Task 4 tests this.
3. **A Strapi entry is hidden or unpublished after it was indexed.** The next Strapi sync removes its rows. Task 6 tests this.
4. **The portfolio export is unreachable, answers 401, or returns zero entries during a Strapi sync.** The sync stops and deletes nothing, so a blip never empties the Strapi part of the index. Task 6 tests this.
5. **The gateway returns the wrong number of vectors, or vectors of the wrong width.** `EmbeddingError` is raised, and nothing for that source is written. Tasks 2 and 3 test this.

## Files

| File                                                                                                                           | Responsibility                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `services/intel-engine/requirements.in`, `requirements.txt`, `requirements-dev.txt`, `Dockerfile`, `scripts/live_smoke.py`     | the pinned stack; the old live test, now a manual script                          |
| `services/intel-engine/app/services/embedder.py`                                                                               | `Embedder`, `VoyageEmbedder`, `GatewayEmbedder`, `get_embedder`, `EmbeddingError` |
| `services/intel-engine/app/services/sources.py`                                                                                | `classify_visibility`, `doc_url`, `doc_title` (pure)                              |
| `services/intel-engine/app/services/indexer.py`                                                                                | writes chunks with model, visibility and URL; one shared write path               |
| `services/intel-engine/app/services/retriever.py`                                                                              | model- and visibility-filtered search returning title and URL                     |
| `services/intel-engine/app/services/strapi_source.py`                                                                          | fetches the portfolio export and turns entries into chunks                        |
| `services/intel-engine/app/services/retrieval_gate.py`, `tests/fixtures/retrieval_questions.json`, `scripts/retrieval_gate.py` | scoring, the decision rule, the question set, the manual live run                 |
| `services/intel-engine/app/core/llm.py`                                                                                        | `get_chat_model()`: LangChain chat model on the gateway                           |
| `apps/portfolio/src/pages/api/knowledge-export.json.ts`, `src/lib/utils/knowledge-export.ts` (+ test)                          | public Strapi content as plain-text entries                                       |
| `apps/portfolio/src/lib/utils/chat/context.ts`, `prompt.ts`                                                                    | sources passed to Rin, and the citation rule                                      |
| `packages/constants/src/ai-models.ts`, `packages/utils/src/__tests__/ai-models.test.ts`                                        | `CHAT_MODELS` with Kimi and Qwen                                                  |
| `.circleci/config.yml`                                                                                                         | Python 3.13 and a pgvector service container for `intel_engine_tests`             |

**Database tests.** Tests marked `@pytest.mark.db` need a real Postgres with pgvector. `TEST_DATABASE_URL` points at one:

- **Locally:** `docker run -d --rm --name ie-pg -e POSTGRES_PASSWORD=test -p 55432:5432 pgvector/pgvector:0.8.1-pg16` and `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres`.
- **In CI:** the same image runs as a secondary container.
- **When the URL is unset:** `conftest.py` skips these tests, unless `REQUIRE_DB_TESTS=1` (set in CI), in which case it fails them.
- **Isolation:** each db test runs `init_vector_store()` and then truncates `knowledge_items`.

---

### Task 1: A pinned, current intel-engine stack on Python 3.13

**Files:**

- Create: `services/intel-engine/requirements.in`, `services/intel-engine/scripts/live_smoke.py` (moved from `test_integrations.py`)
- Modify:
  - `services/intel-engine/requirements.txt` (compiled)
  - `requirements-dev.txt` (compiled from a new `requirements-dev.in`)
  - `Dockerfile`, `openapi.json`, `tests/conftest.py`
  - `.circleci/config.yml` (`intel_engine_tests`)
- Delete: `services/intel-engine/test_integrations.py`

**Interfaces:**

- Produces:
  - The DB test fixture `db` in `tests/conftest.py`: it initialises the vector store and truncates `knowledge_items` per test.
  - The `@pytest.mark.db` marker, registered in `pytest.ini`.

**`requirements.in`:**

- **Keep, unpinned:** `fastapi`, `uvicorn`, `requests`, `pydantic`, `sqlalchemy`, `psycopg[binary]`, `psycopg-pool`, `pgvector`, `langsmith`, `python-dotenv`, `langchain`, `langchain-core`, `langchain-text-splitters`, `langchain-community` (for `TextLoader`, `PyPDFLoader`), `langchain-postgres`, `langgraph`, `langgraph-checkpoint-postgres`, `clickhouse-connect`, `sse-starlette`, `pypdf`, `voyageai` (until the cutover), `httpx`, `langchain-anthropic` (Task 10 replaces it).
- **Drop:** `unstructured`, `unstructured[md]`, `markdown` and `langchain-voyageai`. Nothing imports them. Confirm with `grep -rn "unstructured\|import markdown\|langchain_voyageai" app main.py` before dropping.
- **`requirements-dev.in`:** `pytest`, `httpx`.

- [ ] **Step 1: Write the failing test** in `tests/test_stack.py`:

```python
def test_every_requirement_is_pinned_exactly():
    for name in ("requirements.txt", "requirements-dev.txt"):
        for line in (ENGINE_DIR / name).read_text().splitlines():
            line = line.split("#")[0].strip()
            if line:
                assert "==" in line and ">=" not in line, f"{name}: {line}"
def test_dropped_packages_are_gone():          # no unstructured, langchain-voyageai, markdown== in requirements.txt
def test_image_uses_python_3_13():             # "FROM python:3.13-slim" in Dockerfile
def test_live_smoke_is_not_collected():        # tests/ has no test_integrations*; scripts/live_smoke.py exists
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd services/intel-engine && .venv-tests/bin/pytest tests/test_stack.py -q`
Expected: FAIL. The `>=` floats in `requirements.txt` fail the first test, and the Dockerfile is still on 3.11.

- [ ] **Step 3: Implement**

- Write both `.in` files and compile both with the command in Global Constraints. Set `FROM python:3.13-slim`.
- Rebuild the test environment: `uv venv -p 3.13 .venv-tests --clear`, then install both compiled files.
- **Move the live test.** `git mv test_integrations.py scripts/live_smoke.py`, with a docstring: "Manual live smoke test: calls the real Voyage and gateway APIs, run only on the owner's go." Task 10 changes its contents.
- **conftest:**
  - When `TEST_DATABASE_URL` is set, set `DATABASE_URL` to it before anything imports `app`.
  - Add the `db` fixture and the skip/fail rule from "Database tests".
- **CI.** `intel_engine_tests` uses `cimg/python:3.13` plus a secondary image `pgvector/pgvector:0.8.1-pg16` (`POSTGRES_PASSWORD: test`). Set `TEST_DATABASE_URL=postgresql://postgres:test@localhost:5432/postgres` and `REQUIRE_DB_TESTS=1`.
- Regenerate `openapi.json`.

- [ ] **Step 4: Run the whole suite**

Run: `.venv-tests/bin/pytest -q`
Expected: all pass, including `test_sage.py`, `test_bridge_reporting.py` and `test_openapi.py`. If a bumped package breaks existing code, fix the call site and note the API change in the commit body.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/{requirements.in,requirements.txt,requirements-dev.in,requirements-dev.txt,Dockerfile,pytest.ini,openapi.json,tests/conftest.py,tests/test_stack.py,scripts/live_smoke.py} services/intel-engine/test_integrations.py .circleci/config.yml
git commit -m "⬆️ build(intel-engine): pin the stack exactly on python 3.13 and drop unused packages"
```

### Task 2: One embedder interface

**Files:**

- Create: `services/intel-engine/app/services/embedder.py`, `tests/test_embedder.py`
- Modify:
  - `app/services/indexer.py`: replace the `voyage_client` and `_get_embedding` uses with `get_embedder()`.
  - `app/services/indexer.py` (`init_vector_store`): remove the `TRUNCATE`-and-alter dimension migration.
  - `app/services/retriever.py`.

**Interfaces:**

- Produces:
  - `class EmbeddingError(Exception)`.
  - `class Embedder(Protocol)` with:
    - `model_id: str` and `dimensions: int`
    - `embed_documents(texts: list[str]) -> list[list[float]]`
    - `embed_query(text: str) -> list[float]`
  - `VoyageEmbedder(model: str = "voyage-3")`.
  - `GatewayEmbedder(model: str, api_key: str, base_url: str = "https://ai-gateway.vercel.sh/v1", http: httpx.Client | None = None, batch_size: int = 64)`.
  - `EMBEDDING_DIMENSIONS: dict[str, int]` (the table in Global Constraints) and `VECTOR_COLUMN_DIMENSIONS = 1024`.
  - `get_embedder(name: str | None = None) -> Embedder`: `name` defaults to `EMBEDDER`, which defaults to `voyage`.

**Rules:**

- **Imports:** `voyageai` is imported only inside `VoyageEmbedder.__init__`.
- **`GatewayEmbedder`:**
  - Requests: it POSTs `{"model", "input": [...]}` to `{base_url}/embeddings` with `Authorization: Bearer {api_key}`, in batches of `batch_size`, and orders results by `data[].index`.
  - Errors: a non-2xx response, a count mismatch, or a vector whose width isn't `dimensions` raises `EmbeddingError` naming the model and the problem.
  - Queries: `embed_query` prepends the Qwen instruction when `"qwen3-embedding" in model`.
- **`get_embedder`:**
  - Raises `EmbeddingError` for an unknown `EMBEDDER` (listing `voyage, gateway`) or an unknown model.
  - Raises it when `dimensions != VECTOR_COLUMN_DIMENSIONS` ("needs a vector column migration").
  - Raises it when `gateway` has no `AI_GATEWAY_API_KEY`.
- **Calling embedders:** `indexer.py` and `retriever.py` call embedders through `asyncio.to_thread`. The indexer embeds a source's chunks in one `embed_documents` call.

- [ ] **Step 1: Write the failing tests** in `tests/test_embedder.py`. The gateway runs through `httpx.MockTransport`; no network.

```python
def test_gateway_posts_batches_and_orders_by_index():      # 130 texts, batch 64 -> 3 requests; out-of-order indices reordered
def test_gateway_sends_the_bearer_key_and_model():
def test_gateway_prefixes_qwen_queries_only():              # embed_query input starts with "Instruct: "; embed_documents raw
def test_gateway_error_status_raises():                     # 401 -> EmbeddingError mentioning 401
def test_gateway_wrong_count_raises():                      # 2 texts, 1 vector
def test_gateway_wrong_width_raises():                      # 768-wide vector for a 1024 model
def test_get_embedder_defaults_to_voyage(monkeypatch):      # EMBEDDER unset -> model_id "voyage-3" (voyageai.Client patched)
def test_get_embedder_gateway_reads_model_and_key(monkeypatch):
def test_get_embedder_refuses_unknown_name_and_model(monkeypatch):
def test_get_embedder_refuses_a_wider_model(monkeypatch):   # EMBEDDING_MODEL=alibaba/qwen3-embedding-4b -> "migration"
def test_get_embedder_gateway_requires_a_key(monkeypatch):
def test_voyage_uses_document_and_query_input_types(monkeypatch):   # fake voyageai.Client records input_type
def test_nothing_else_imports_voyageai():
    for path in (ENGINE_DIR / "app").rglob("*.py"):
        if path.name != "embedder.py":
            assert "voyageai" not in path.read_text(), path
```

- [ ] **Step 2: Run them and watch them fail**

Run: `.venv-tests/bin/pytest tests/test_embedder.py -q`
Expected: FAIL (`ModuleNotFoundError: app.services.embedder`).

- [ ] **Step 3: Implement `embedder.py`, then switch `indexer.py` and `retriever.py` to `get_embedder()`**

In `init_vector_store`, a column whose width differs from `VECTOR_COLUMN_DIMENSIONS` now logs an error and changes nothing. Today it truncates the table.

- [ ] **Step 4: Run the whole suite**

Run: `.venv-tests/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/app/services/{embedder.py,indexer.py,retriever.py} services/intel-engine/tests/test_embedder.py
git commit -m "✨ feat(intel-engine): one embedder interface for voyage and the ai gateway"
```

### Task 3: Every row knows its model, its visibility and its link

**Files:**

- Create: `services/intel-engine/app/services/sources.py`, `tests/test_sources.py`, `tests/test_indexer_db.py`
- Modify:
  - `app/core/database.py`: `KnowledgeChunk` gains `embedding_model`, `visibility`, `url`.
  - `app/services/indexer.py`.

**Interfaces:**

- Consumes: `get_embedder`, `Embedder`, `EmbeddingError` (Task 2); the `db` fixture (Task 1).
- Produces:
  - `classify_visibility(path: str) -> Literal["public", "internal"]`.
  - `doc_url(path: str) -> str | None`: `None` when `GITHUB_REPO` is unset.
  - `doc_title(text: str, path: str) -> str`: the first `# ` heading, or else the file name without its extension.
  - In `indexer.py`: `async write_source(session, *, source: str, type: str, title: str, url: str | None, visibility: str, text: str, content_hash: str, metadata: dict, embedder: Embedder) -> int`, which returns the number of chunks written.
  - Also in `indexer.py`: `async is_current(session, *, source: str, content_hash: str, model_id: str) -> bool`.
  - `index_github_docs(force=False, embedder=None)` and `index_docs_folder(path, force=False, embedder=None)`: when `embedder` is `None`, they use `get_embedder()`.

**Rules:**

- **New columns,** added by `init_vector_store` with `ADD COLUMN IF NOT EXISTS`: `embedding_model VARCHAR(128)`, `visibility VARCHAR(16)`, `url TEXT`. Then it backfills without re-embedding: every row with `embedding_model IS NULL` gets `voyage-3` (every existing vector came from it), and every docs row with `visibility IS NULL` gets `classify_visibility(source)` and `doc_url(source)`.
- **`is_current`** is true when a row exists with that `source`, `file_hash` and `embedding_model`, and a non-null `visibility`. A file indexed only by another model counts as changed for this one.
- **`write_source`:**
  - It splits `text` with the existing splitter and embeds every chunk in one `embed_documents` call before touching the table.
  - Then, in one transaction, it deletes rows where `source = :source AND embedding_model = :model` and inserts the new chunks. An embedding failure leaves the old rows alone.
  - Rows carry `title` (the source title, the same on every chunk), `url`, `visibility`, `embedding_model`, `type`, and `metadata` (`chunk`, plus any metadata passed in).
- **Obsolete docs** are removed for every model: the `source != ALL(:sources)` cleanup stays model-agnostic.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_sources.py
@pytest.mark.parametrize("path,expected", [
    ("docs/incidents/2026-08-02-x/README.md", "internal"), ("docs/audits/2026-11-13-accessibility.md", "internal"),
    ("SECURITY.md", "internal"), ("services/api/Security/notes.md", "internal"),
    ("docs/CONTEXT.md", "public"), ("services/clickhouse/README.md", "public"), ("docs/securityless.md", "public"),
])
def test_classify_visibility(path, expected):
def test_doc_url_points_at_main_on_github(monkeypatch):   # GITHUB_REPO=o/r -> https://github.com/o/r/blob/main/docs/CONTEXT.md
def test_doc_url_without_repo_is_none(monkeypatch):
def test_doc_title_uses_the_first_heading_else_the_file_name():

# tests/test_indexer_db.py  (@pytest.mark.db; FakeEmbedder(model_id, dimensions=1024) returns deterministic vectors)
async def test_write_source_tags_model_visibility_url_and_title(db):
async def test_rewrite_replaces_only_the_same_models_rows(db):        # voyage rows survive a gateway write of the same source
async def test_is_current_is_false_for_another_model(db):
async def test_failed_embedding_keeps_the_old_rows(db):               # FakeEmbedder raising EmbeddingError on the second write
async def test_backfill_tags_existing_rows_without_reembedding(db):   # insert a legacy row (NULL model/visibility); init -> voyage-3, public/internal, url
```

- [ ] **Step 2: Run them and watch them fail**

Run: `TEST_DATABASE_URL=... .venv-tests/bin/pytest tests/test_sources.py tests/test_indexer_db.py -q`
Expected: FAIL (the module and columns don't exist).

- [ ] **Step 3: Implement `sources.py`, the columns and backfill, and `write_source` and `is_current`; rewrite both doc paths on top of them**

- [ ] **Step 4: Run the whole suite with the database**

Run: `TEST_DATABASE_URL=... REQUIRE_DB_TESTS=1 .venv-tests/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/app/services/{sources.py,indexer.py} services/intel-engine/app/core/database.py services/intel-engine/tests/{test_sources.py,test_indexer_db.py}
git commit -m "✨ feat(intel-engine): tag every vector with its model, visibility and source link"
```

### Task 4: Search reads one model, Rin sees public rows, and the sync can build a model's rows

**Files:**

- Modify:
  - `services/intel-engine/app/services/retriever.py`
  - `app/api/indexing.py`, `app/api/schemas.py`
  - `app/core/brain.py`: `node_retrieve_knowledge` passes `include_internal=True`.
  - `openapi.json`
- Create: `services/intel-engine/tests/test_retriever_db.py`, `tests/test_indexing_api.py`

**Interfaces:**

- Consumes: the Task 3 columns; `get_embedder` (Task 2).
- Produces:
  - `async find_relevant_docs(query: str, top_k: int = 5, include_internal: bool = False, source_type: str | None = None, embedder: Embedder | None = None) -> list[dict]`. Each result has the keys `content`, `source`, `title`, `url`, `type`, `distance`.
  - `GET /knowledge/search` and `POST /knowledge/search` return `public` rows only.
  - `POST /knowledge/sync` takes the query parameters `target`, `embedder` and `force`:
    - `target`: `docs` | `strapi` | `all`, default `all`. The `strapi` target is wired in Task 6; until then it answers 422 "strapi sync not available yet".
    - `embedder`: optional, `voyage` | `gateway`. When set, the sync builds rows for that embedder instead of the current one. This is how the Qwen rows get built before the flip.

**Rules:**

- The search SQL adds `WHERE embedding_model = :model` (the embedder's `model_id`) and, unless `include_internal`, `AND visibility = 'public'`. `source_type` filters on `type`.
- The recency blend stays.
- An empty result is an empty list.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_retriever_db.py  (@pytest.mark.db)
async def test_search_returns_only_the_current_models_rows(db):     # same text indexed by two fake models; results all from the queried one
async def test_search_with_no_rows_for_the_model_is_empty(db):
async def test_rin_search_hides_internal_rows(db):                  # an incidents doc never returned by default; returned with include_internal
async def test_results_carry_title_url_and_type(db):
async def test_source_type_filter(db):

# tests/test_indexing_api.py  (TestClient; retriever and indexer patched with fakes)
def test_search_get_is_public_only_and_returns_links():             # find_relevant_docs called with include_internal=False
def test_sync_builds_rows_for_a_named_embedder():                   # ?target=docs&embedder=gateway -> index_github_docs(force=False, embedder=<gateway>)
def test_sync_rejects_an_unknown_target_or_embedder():              # 422
```

- [ ] **Step 2: Run them and watch them fail**

Run: `TEST_DATABASE_URL=... .venv-tests/bin/pytest tests/test_retriever_db.py tests/test_indexing_api.py -q`
Expected: FAIL.

- [ ] **Step 3: Implement, then regenerate `openapi.json`**

- [ ] **Step 4: Run the whole suite with the database**

Run: `TEST_DATABASE_URL=... REQUIRE_DB_TESTS=1 .venv-tests/bin/pytest -q`
Expected: all pass, including `test_openapi.py` against the new spec.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/app/services/retriever.py services/intel-engine/app/api/{indexing.py,schemas.py} services/intel-engine/app/core/brain.py services/intel-engine/openapi.json services/intel-engine/tests/{test_retriever_db.py,test_indexing_api.py}
git commit -m "✨ feat(intel-engine): search one model at a time and return public sources with links"
```

### Task 5: The portfolio exports its public content as plain text

**Files:**

- Create:
  - `apps/portfolio/src/lib/utils/knowledge-export.ts` and its test `knowledge-export.test.ts`
  - `apps/portfolio/src/pages/api/knowledge-export.json.ts` and its test `knowledge-export.json.test.ts`

**Interfaces:**

- Produces:
  - `type KnowledgeEntry = { source_type: 'project' | 'post' | 'service' | 'experience' | 'about'; key: string; document_id?: string; title: string; url: string; text: string; updated_at: string | null }`.
  - `toPlainText(value: unknown): string`.
  - `buildKnowledgeEntries(input: { projects: Project[]; posts: BlogPost[]; services: Service[]; experiences: Experience[]; about: AboutData | null }): KnowledgeEntry[]`.
  - `GET /api/knowledge-export.json` returns `{ "entries": KnowledgeEntry[] }`.

**Rules:**

- **Visibility.** The input already comes through the site's own selectors, which the endpoint calls:
  - `getProjects('listed')`, `getPosts()`, `getServices()`, `getExperiences()`, `getAbout()`.
  - `buildKnowledgeEntries` then drops posts with `status === 'Planned'`, services with `enable === false`, and any entry without a slug where a page needs one.
- **URLs:**
  - Projects: `/projects/{slug}`. Posts: `post.url`. Services: `/#services`. Experiences: `/experiences/{slug}`. About: `/about`.
  - `key` is the slug, or the id when there is no slug. For about it is `about`.
  - Take `document_id` from the transformed object if it carries one; check the `@aazucena/types` shapes.
- **Titles:**
  - Projects, posts and services: their own title or name.
  - Experiences: `{role} at {company}`.
  - About: `About {name}`.
- **Text:**
  - The title, then the short description, description and highlights, flattened by `toPlainText`.
  - Projects also get their stack names, and posts their tags.
- **`toPlainText`:**
  - **Strings** are markdown: drop heading and emphasis markers and code fences, and turn `[text](url)` into `text`.
  - **Arrays** are Strapi blocks: collect `text` from children recursively, with blocks joined by a blank line.
  - Anything else becomes `''`.
- **Endpoint:**
  - It is server-rendered (`export const prerender = false`).
  - It needs `X-API-Key` equal to `INTEL_ENGINE_API_KEY`: a missing or wrong key is a 401. With the env unset it answers 503 "knowledge export is not configured", so it is never open by accident.
  - The response is `Cache-Control: no-store`.

- [ ] **Step 1: Write the failing tests** (vitest; `@aazucena/api` is mocked with `vi.mock` in the endpoint test):

```ts
// knowledge-export.test.ts
it('links listed projects to their page'); // { slug: 'atlas' } -> url '/projects/atlas', source_type 'project'
it('drops planned posts and keeps external links'); // Planned dropped; isExternal post keeps https url
it('drops disabled services');
it('titles experiences by role and company');
it('flattens markdown and blocks to plain text'); // '## Hi **there** [docs](/x)' -> 'Hi there docs'; blocks -> two paragraphs
it('drops an entry that needs a slug and has none');

// knowledge-export.json.test.ts
it('answers 503 when the key is not configured');
it('answers 401 without the right key');
it('returns entries from the site selectors with the right key'); // getProjects called with 'listed'
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter portfolio test`
Expected: FAIL (the modules don't exist).

- [ ] **Step 3: Implement both files**

- [ ] **Step 4: Run the tests and type-check**

Run: `pnpm --filter portfolio test && pnpm --filter portfolio type-check`
Expected: all pass, 0 errors. The portfolio token guard stays green (`pnpm --filter @aazucena/design-system test`).

- [ ] **Step 5: Commit**

```bash
git add apps/portfolio/src/lib/utils/knowledge-export.ts apps/portfolio/src/lib/utils/knowledge-export.test.ts apps/portfolio/src/pages/api/knowledge-export.json.ts apps/portfolio/src/pages/api/knowledge-export.json.test.ts
git commit -m "✨ feat(portfolio): export public cms content as plain text for the knowledge index"
```

### Task 6: intel-engine indexes the Strapi export

**Files:**

- Create: `services/intel-engine/app/services/strapi_source.py`, `tests/test_strapi_source.py`, `tests/test_strapi_source_db.py`
- Modify: `app/api/indexing.py` (wire `target=strapi` and `all`), `main.py` (the boot sync also runs the Strapi sync)

**Interfaces:**

- Consumes: `write_source`, `is_current` (Task 3); `get_embedder` (Task 2); the export shape (Task 5).
- Produces:
  - `class StrapiSyncError(Exception)`.
  - `async fetch_export(base_url: str, api_key: str, http: httpx.AsyncClient) -> list[dict]`.
  - `async index_strapi(force: bool = False, embedder: Embedder | None = None, http: httpx.AsyncClient | None = None) -> dict[str, int]`, which returns counts for the keys `indexed`, `skipped`, `removed` and `kept_types`.

**Rules:**

- **`fetch_export`:**
  - GETs `{PORTFOLIO_URL}/api/knowledge-export.json` with `X-API-Key: {INTEL_ENGINE_API_KEY}` and a 15 s timeout.
  - Raises `StrapiSyncError` on a non-2xx response, an invalid shape, or **zero entries**.
- **`index_strapi`:**
  - Each entry becomes the source `strapi:{source_type}:{key}`, hashed as the md5 of `title`, `url` and `text`.
  - Entries already current for the model are skipped.
  - The rest go through `write_source(type="strapi", visibility="public", metadata={"source_type", "document_id", "updated_at"})`.
- **Removing hidden entries.** After writing, it deletes `type='strapi'` rows whose source is no longer exported, but only for source types the export returned at least one entry for.
  - A type that came back empty keeps its rows and is counted in `kept_types`, with a warning logged. `@aazucena/api` returns `[]` when Strapi fails, so an empty type is never trusted as "all deleted".
- **A failed fetch deletes nothing.**
- **Boot:** after the docs sync, `main.py` runs `index_strapi()`. A failure is logged and never fatal. `PORTFOLIO_URL` is unset in development, so the step is skipped with a log line.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_strapi_source.py  (httpx.MockTransport)
async def test_fetch_sends_the_key_and_returns_entries():
async def test_fetch_refuses_401_bad_shape_and_zero_entries():     # each -> StrapiSyncError

# tests/test_strapi_source_db.py  (@pytest.mark.db, FakeEmbedder, fetch patched)
async def test_entries_become_public_rows_with_title_and_url(db):
async def test_unchanged_entries_are_skipped(db):
async def test_an_entry_hidden_since_the_last_sync_is_removed(db):
async def test_a_failed_fetch_deletes_nothing(db):
async def test_a_type_that_comes_back_empty_keeps_its_rows(db):    # posts present before; export now has projects only
```

- [ ] **Step 2: Run them and watch them fail**

Run: `TEST_DATABASE_URL=... .venv-tests/bin/pytest tests/test_strapi_source.py tests/test_strapi_source_db.py -q`
Expected: FAIL.

- [ ] **Step 3: Implement it, wire the sync targets and the boot step, and regenerate `openapi.json` if the routes changed**

- [ ] **Step 4: Run the whole suite with the database**

Run: `TEST_DATABASE_URL=... REQUIRE_DB_TESTS=1 .venv-tests/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/app/services/strapi_source.py services/intel-engine/app/api/indexing.py services/intel-engine/main.py services/intel-engine/openapi.json services/intel-engine/tests/{test_strapi_source.py,test_strapi_source_db.py}
git commit -m "✨ feat(intel-engine): index the public cms content next to the docs"
```

### Task 7: The comparison gate

**Files:**

- Create:
  - `services/intel-engine/app/services/retrieval_gate.py`
  - `tests/fixtures/retrieval_questions.json`
  - `scripts/retrieval_gate.py`
  - `tests/test_retrieval_gate.py`

**Interfaces:**

- Consumes: `find_relevant_docs(..., include_internal=False, embedder=...)` (Task 4); `index_github_docs(embedder=...)` (Task 3); `index_strapi(embedder=...)` (Task 6); `get_embedder(name)` (Task 2).
- Produces:
  - `@dataclass(frozen=True) class Question` with `id: str`, `question: str`, `expected: tuple[str, ...]` and `draft: bool`.
  - `@dataclass(frozen=True) class Score` with `hit_at_5: float` and `mrr: float`.
  - `load_questions(path: Path, *, live: bool) -> list[Question]`.
  - `hit_at_k(ranked: list[str], expected: set[str], k: int = 5) -> bool`.
  - `reciprocal_rank(ranked: list[str], expected: set[str], k: int = 5) -> float`.
  - `score(ranked_by_question: dict[str, list[str]], questions: list[Question]) -> Score`.
  - `decide(voyage: Score, qwen: Score) -> Literal["switch", "try-4b"]`.
  - `async run_gate(questions: list[Question], search: Callable[[str, Embedder], Awaitable[list[str]]], embedders: dict[str, Embedder]) -> dict[str, Score]`.

**Rules:**

- **Matching:** `expected` holds `source` values. For docs that's the repo path (`services/clickhouse/README.md`); for Strapi entries it's the source key (`strapi:experience:{slug}`). A result matches when its `source` is in `expected`.
- **Reciprocal rank** is `1 / rank` of the first match within the top `k`, or else 0. MRR is the mean.
- **The decision rule,** as the spec states it: `switch` when `qwen.hit_at_5 >= voyage.hit_at_5` and `voyage.mrr - qwen.mrr <= 0.05`; otherwise `try-4b`. The 4B model needs a vector column migration, which this plan doesn't build.
- **`load_questions`** requires 15–20 questions with unique ids, at least 5 docs questions (expected paths) and at least 5 Strapi questions (`strapi:` keys). With `live=True` it refuses any question still marked `draft`, and the error lists their ids.
- **The question set:**
  - **12 docs questions with exact paths,** written from the repo. Only public docs (Rin's view), for example:
    - "How are ClickHouse migrations applied?" → `services/clickhouse/README.md`
    - "Why was Plausible removed?" → `docs/features/plausible-removal.md`
    - "What does intel-bridge check?" → `services/intel-bridge/README.md`
  - **6 Strapi questions** (a role, a project, a blog post, a service, the about page, a second project) as `"draft": true` with `"expected": []`. Before the live run, the owner fills in each key from the export (`GET /api/knowledge-export.json`).
- **`scripts/retrieval_gate.py`:**
  - It refuses to run without `--confirm-live` (exit code 2, with a message that both APIs bill).
  - With the flag it:
    1. builds rows for both embedders: `index_github_docs(embedder=…)` and `index_strapi(embedder=…)` for `voyage` and `gateway`;
    2. runs every question through `find_relevant_docs(include_internal=False, embedder=…)`;
    3. prints a table (model, hit@5, MRR) and the verdict.
  - It never changes `EMBEDDER`.

- [ ] **Step 1: Write the failing tests** in `tests/test_retrieval_gate.py`:

```python
def test_hit_at_k_and_reciprocal_rank():           # ranked [a,b,c], expected {c} -> hit True, rr 1/3; expected {z} -> False, 0
def test_score_averages_over_questions():
@pytest.mark.parametrize("qwen,verdict", [
    (Score(0.90, 0.80), "switch"), (Score(0.90, 0.76), "switch"), (Score(0.90, 0.74), "try-4b"), (Score(0.85, 0.90), "try-4b"),
])
def test_decide_follows_the_rule(qwen, verdict):    # voyage = Score(0.90, 0.80)
def test_committed_questions_load_for_tests():      # load_questions(fixture, live=False) -> 18, >=5 docs, >=5 strapi
def test_live_load_refuses_drafts():                # live=True -> error naming the draft ids
def test_docs_questions_point_at_files_that_exist_and_are_public():
async def test_run_gate_scores_each_embedder():     # fake search returns ranked sources per embedder; two Scores
def test_script_refuses_without_confirmation():     # scripts/retrieval_gate.main([]) -> 2
```

- [ ] **Step 2: Run them and watch them fail**

Run: `.venv-tests/bin/pytest tests/test_retrieval_gate.py -q`
Expected: FAIL.

- [ ] **Step 3: Implement the module, the question file and the script**

- [ ] **Step 4: Run the whole suite**

Run: `.venv-tests/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/app/services/retrieval_gate.py services/intel-engine/scripts/retrieval_gate.py services/intel-engine/tests/fixtures/retrieval_questions.json services/intel-engine/tests/test_retrieval_gate.py
git commit -m "✨ feat(intel-engine): a comparison gate that decides the embedder switch"
```

### Task 8: Rin names and links its sources

**Files:**

- Modify: `apps/portfolio/src/lib/utils/chat/context.ts` (`fetchRagContext`), `apps/portfolio/src/lib/utils/chat/prompt.ts`
- Create: `apps/portfolio/src/lib/utils/chat/context.test.ts`, and `apps/portfolio/src/components/assistant/utils.test.ts` if it doesn't exist (the renderer tests pass already if links render; they guard the citation path)

**Interfaces:**

- Consumes: the search result shape `{ content, source, title, url, type }` (Task 4).
- Produces:
  - `fetchRagContext(query)` returns blocks of `SOURCE: {title} ({url})\n{content}`, falling back to `SOURCE: {source}` when the title or URL is missing.
  - `buildSystemPrompt` contains the citation rule below.

**The citation rule,** verbatim in the prompt's rules:

> When you use a fact from a SOURCE block or from a page summary above, name it and link it in markdown, e.g. [Atlas](/projects/atlas). If neither covers the question, say you don't know and point to [/contact](/contact). Never invent a source or a link.

- [ ] **Step 1: Write the failing tests** in `context.test.ts`. `fetch` is stubbed with `vi.stubGlobal`, and `import.meta.env` comes from vitest's env:

```ts
it('formats each result with its title and link'); // { title: 'Atlas', url: '/projects/atlas' } -> 'SOURCE: Atlas (/projects/atlas)'
it('falls back to the source path without a title or url');
it('returns an empty string when the engine fails');
it('puts the citation rule in the system prompt'); // buildSystemPrompt(...) contains 'Never invent a source or a link.'

// apps/portfolio/src/components/assistant/utils.test.ts (create it if absent): the chat renders what Rin cites
it('renders a cited relative link as a link'); // renderMarkdown('[Atlas](/projects/atlas)') -> <a href="/projects/atlas">Atlas</a>
it('still drops a javascript: link'); // the sanitizer from the earlier hotfix holds
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter portfolio test`
Expected: FAIL. The format is `SOURCE: {source}` today, and the rule is missing.

- [ ] **Step 3: Implement both changes**

- [ ] **Step 4: Run the tests and type-check**

Run: `pnpm --filter portfolio test && pnpm --filter portfolio type-check`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add apps/portfolio/src/lib/utils/chat/{context.ts,prompt.ts,context.test.ts} apps/portfolio/src/components/assistant/utils.test.ts
git commit -m "✨ feat(portfolio): rin names and links the sources behind its answers"
```

### Task 9: Kimi and Qwen join the chat catalogue

**Files:**

- Modify:
  - `packages/constants/src/ai-models.ts`
  - `packages/utils/src/__tests__/ai-models.test.ts`
  - `apps/analytics/src/app/(dashboard)/ai/page.tsx` (`CLAUDE_MODELS` → `CHAT_MODELS`)
  - `packages/constants/README.md`, `packages/constants/docs/constants-catalog.md`, `packages/constants/docs/usage-patterns.md` (the name and an "Adding a model" note)
- Create: `.changeset/chat-model-catalogue.md` (`@aazucena/constants`: minor)

**Interfaces:**

- Produces:
  - `CHAT_MODELS` (in role order, Claude first within a role):
    1. Opus 5.5 `deep`
    2. Sonnet 5.5 `default`
    3. Kimi K3.1 Pro `default`
    4. Haiku 5.5 `fast`
    5. Qwen 3.8 Flash `fast`
  - `ChatModelId` derived from `CHAT_MODELS`.
  - `ChatModel` gains `provider: 'anthropic' | 'moonshotai' | 'alibaba'`, the gateway id's prefix.
  - `/** @deprecated Use CHAT_MODELS. */ export const CLAUDE_MODELS = CHAT_MODELS`.
  - The legacy price `alibaba/qwen3-embedding-0.6b` (in 0.01, out 0), so embedding spend gets a cost.

- [ ] **Step 1: Update the failing test** in `packages/utils/src/__tests__/ai-models.test.ts`:

```ts
it('keeps one Claude model per role, in role order', () => {
  const claude = CHAT_MODELS.filter((m) => m.provider === 'anthropic');
  expect(claude.map((m) => m.role)).toEqual(['deep', 'default', 'fast']);
});
it('offers Kimi and Qwen through the gateway', () => {
  expect(CHAT_MODELS.find((m) => m.id === 'moonshotai/kimi-k3.1-pro')).toMatchObject({
    role: 'default',
    price: { in: 2.0, out: 10.0 },
  });
  expect(CHAT_MODELS.find((m) => m.id === 'alibaba/qwen3.8-flash')).toMatchObject({
    role: 'fast',
    price: { in: 0.15, out: 0.47 },
  });
});
it('derives each provider from the gateway id', () => {
  /* m.id.startsWith(`${m.provider}/`) for all */
});
it('keeps Claude Sonnet as the default chat model', () => {
  expect(DEFAULT_CHAT_MODEL).toBe('anthropic/claude-sonnet-5.5');
});
it('prices the qwen embedding model', () => {
  expect(priceFor('alibaba/qwen3-embedding-0.6b')).toEqual({ in: 0.01, out: 0 });
});
it('keeps CLAUDE_MODELS as a deprecated alias', () => {
  expect(CLAUDE_MODELS).toBe(CHAT_MODELS);
});
```

The existing "every model is priced" and "ids start with anthropic/" tests change to cover `CHAT_MODELS`, dropping the anthropic-only id check.

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm --filter @aazucena/utils test`
Expected: FAIL (`CHAT_MODELS` is not exported).

- [ ] **Step 3: Implement**

- Change the catalogue, rename the analytics usage, and update the three docs.
- Write the changeset: "Chat catalogue: `CHAT_MODELS` adds Kimi K3.1 Pro and Qwen 3.8 Flash through the gateway; `CLAUDE_MODELS` stays as a deprecated alias."
- The analytics AI terminal lists the new models automatically, because it maps over the catalogue.

- [ ] **Step 4: Run the tests and type-check**

Run: `pnpm --filter @aazucena/utils test && pnpm --filter @aazucena/constants exec tsc --noEmit && pnpm --filter analytics type-check && pnpm --filter analytics test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add packages/constants/src/ai-models.ts packages/utils/src/__tests__/ai-models.test.ts "apps/analytics/src/app/(dashboard)/ai/page.tsx" packages/constants/README.md packages/constants/docs/constants-catalog.md packages/constants/docs/usage-patterns.md .changeset/chat-model-catalogue.md
git commit -m "✨ feat(constants): offer kimi and qwen next to claude in the chat catalogue"
```

### Task 10: intel-engine's own model calls go through the gateway

**Files:**

- Create: `services/intel-engine/app/core/llm.py`, `tests/test_llm.py`, `tests/test_librarian_db.py`
- Modify:
  - `app/core/brain.py`: `ChatAnthropic` → `get_chat_model()`; the retrieval node passes title and URL into the context.
  - `app/services/librarian.py`: the index replaces the raw Strapi table reads.
  - `requirements.in` (add `langchain-openai`, drop `langchain-anthropic`) and the recompiled `requirements.txt`.
  - `scripts/live_smoke.py` (gateway and Voyage, no Anthropic key).
  - `tests/conftest.py` (a placeholder `AI_GATEWAY_API_KEY`).

**Interfaces:**

- Consumes: `find_relevant_docs(..., source_type=..., include_internal=...)` (Task 4).
- Produces:
  - `GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1"`.
  - `get_chat_model(temperature: float | None = None) -> BaseChatModel`: `ChatOpenAI(base_url=GATEWAY_BASE_URL, api_key=AI_GATEWAY_API_KEY, model=ENGINE_CHAT_MODEL)`, with `ENGINE_CHAT_MODEL` defaulting to `anthropic/claude-haiku-5.5`.
  - `Librarian.discover_knowledge(query: str, limit: int = 3) -> str`, which returns sections like `[KNOWLEDGE_SOURCE]: {title} ({url})\n{content}` from `find_relevant_docs(query, top_k=limit, source_type="strapi")`.

**Rules:**

- **The gateway is only a client here.** `langchain-openai` speaks the gateway's OpenAI-compatible API, and the provider stays whatever `ENGINE_CHAT_MODEL` names. Note this in the module docstring.
- **Telemetry and `EngineConfig.model`** report `ENGINE_CHAT_MODEL`.
- **The librarian** keeps `is_relevant` and stays a graph node. It no longer reads `reflected_tables`, so hidden or draft Strapi rows can't leak into answers.
- **`/brain/think` is still off by default.** It gets the same sources, tested with mocks only.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_llm.py
def test_chat_model_targets_the_gateway(monkeypatch):     # ENGINE_CHAT_MODEL=moonshotai/kimi-k3.1-pro -> base_url, model, key from env
def test_default_chat_model_is_the_catalogues_fast_claude(monkeypatch):
def test_brain_uses_get_chat_model():                     # "ChatAnthropic" not in brain.py; "get_chat_model" in it

# tests/test_librarian_db.py  (@pytest.mark.db, FakeEmbedder via get_embedder patch)
async def test_librarian_reads_the_index_not_strapi_tables(db):   # strapi row indexed -> shade has its title and url
async def test_librarian_never_returns_docs_rows(db):             # source_type filter
```

- [ ] **Step 2: Run them and watch them fail**

Run: `TEST_DATABASE_URL=... .venv-tests/bin/pytest tests/test_llm.py tests/test_librarian_db.py -q`
Expected: FAIL.

- [ ] **Step 3: Implement**

Recompile the requirements, reinstall `.venv-tests`, and regenerate `openapi.json` if it changed.

- [ ] **Step 4: Run the whole suite with the database**

Run: `TEST_DATABASE_URL=... REQUIRE_DB_TESTS=1 .venv-tests/bin/pytest -q`
Expected: all pass, and `grep -rn "langchain_anthropic\|ChatAnthropic" app main.py` finds nothing.

- [ ] **Step 5: Commit, one concern each**

```bash
git add services/intel-engine/app/core/{llm.py,brain.py} services/intel-engine/requirements.in services/intel-engine/requirements.txt services/intel-engine/tests/{test_llm.py,conftest.py} services/intel-engine/scripts/live_smoke.py
git commit -m "✨ feat(intel-engine): route its own model calls through the ai gateway"
git add services/intel-engine/app/services/librarian.py services/intel-engine/tests/test_librarian_db.py
git commit -m "🔒 fix(intel-engine): the librarian reads public indexed content, not raw cms tables"
```

### Task 11: Configuration and the owner runbook

**Files:**

- Create: `services/intel-engine/.env.example`
- Modify:
  - `services/intel-engine/compose.yml`, `services/intel-engine/README.md`
  - `apps/portfolio/.env.example` (a comment on `INTEL_ENGINE_API_KEY`)
  - `docs/CONTEXT.md`, `docs/next-release-backlog.md`
  - `docs/features/retrieval-and-models.md` (status line)

**Interfaces:**

- Consumes: every name above.
- Produces: nothing.

- [ ] **Step 1: Write a test that the example lists every variable the engine reads**, in `tests/test_env_example.py`:

```python
def test_env_example_lists_every_variable_the_engine_reads():
    read = set(re.findall(r"""os\.(?:getenv|environ\.get)\(\s*["']([A-Z_][A-Z0-9_]*)["']""",
                          "\n".join(p.read_text() for p in ENGINE_SOURCES)))  # app/**/*.py + main.py
    listed = set(re.findall(r"^([A-Z_][A-Z0-9_]*)=", (ENGINE_DIR / ".env.example").read_text(), re.M))
    assert read - listed == set(), sorted(read - listed)
```

Run: `.venv-tests/bin/pytest tests/test_env_example.py -q`
Expected: FAIL (no `.env.example` yet).

- [ ] **Step 2: Write `.env.example`, then run the test again and watch it pass**

`.env.example` has one comment line per variable, including these:

- `EMBEDDER=voyage`, with the comment "gateway only after the comparison gate passes".
- `EMBEDDING_MODEL=alibaba/qwen3-embedding-0.6b`.
- `AI_GATEWAY_API_KEY=`, `VOYAGE_API_KEY=` (removed after the cutover), `ENGINE_CHAT_MODEL=anthropic/claude-haiku-5.5`.
- `PORTFOLIO_URL=`, `INTEL_ENGINE_API_KEY=` (this key also authorises the portfolio's knowledge export).
- `ENGINE_ENV=development`, `HEARTBEAT_INTERVAL=300`, `TEST_DATABASE_URL=`.

`compose.yml` passes the new variables through. Drop `ANTHROPIC_API_KEY` from compose and the example if nothing reads it after Task 10.

- [ ] **Step 3: Rewrite the README sections**

The intel-engine README covers:

- **Embeddings:** the interface, `EMBEDDER`, the widths, and why a wider model is refused.
- **Sources and visibility:** the internal paths, the doc links, the Strapi rules.
- **The Strapi sync:** the export, the type-safety rule, the targets.
- **The comparison gate:** the questions, the metrics, the rule, the drafts.
- **Tests:** the pgvector container command.
- **An Owner runbook, in this order:**
  1. **Set the new variables.** On intel-engine (Railway): `AI_GATEWAY_API_KEY`, `PORTFOLIO_URL`, and optionally `ENGINE_CHAT_MODEL`. Leave `EMBEDDER` unset. The portfolio already has `INTEL_ENGINE_API_KEY`, which now also guards the export.
  2. **Merge and deploy.** Boot backfills the old rows as `voyage-3` and indexes docs and Strapi content with Voyage. Rin starts citing sources.
  3. **Add the Strapi webhook.** In the Strapi admin (Settings → Webhooks):
     - URL: `{engine}/knowledge/sync?target=strapi`
     - Header: `X-API-Key: {INTEL_ENGINE_API_KEY}`
     - Events: entry publish, unpublish, update and delete.
  4. **Fill in the six draft Strapi questions** in `tests/fixtures/retrieval_questions.json` from the export's keys, and commit them.
  5. **On your go, run `python scripts/retrieval_gate.py --confirm-live`** on the intel-engine service (`railway ssh`). It embeds the corpus with both models, which costs cents, and prints hit@5, MRR and the verdict.
  6. **Act on the verdict.**
     - **"switch":** set `EMBEDDER=gateway` and redeploy. Confirm `/knowledge/search` returns results. Then `DELETE FROM knowledge_items WHERE embedding_model = 'voyage-3'`, remove `VOYAGE_API_KEY`, and schedule the small follow-up that deletes `VoyageEmbedder` and `voyageai`.
     - **"try-4b":** stay on Voyage. Record the numbers in the spec. The 4B model needs its own column migration plan.

- [ ] **Step 4: Update the docs and check formatting**

- **`docs/CONTEXT.md`:** add one paragraph, "**Retrieval tags every vector with its model.**" Cover:
  - the `Embedder` interface and `EMBEDDER`;
  - search filtered by model and visibility;
  - the Strapi export as the one place visibility is decided;
  - the gate deciding any switch.
- **Backlog:** add the owner runbook item.
- **Spec status line:** say it's planned, linking this plan.

Run: `pnpm exec prettier --check services/intel-engine/README.md docs/CONTEXT.md docs/next-release-backlog.md docs/features/retrieval-and-models.md`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/{.env.example,compose.yml,README.md} services/intel-engine/tests/test_env_example.py apps/portfolio/.env.example
git commit -m "📝 docs(intel-engine): retrieval settings, the gate and the cutover runbook"
git add docs/CONTEXT.md docs/next-release-backlog.md docs/features/retrieval-and-models.md
git commit -m "📝 docs: retrieval tags every vector with its model"
```

---

## Calls made in this plan (author's, for the owner to check)

- **Python 3.13, and `unstructured` dropped.** Nothing imports `unstructured`, `markdown` or `langchain-voyageai`, so they go, and the heaviest install goes with them. The spec allowed 3.12 or 3.13; 3.12 is the fallback if a package lacks 3.13 support.
- **Strapi content comes through a portfolio endpoint,** not a Python Strapi client. The export reuses the exact selectors the site uses (`getProjects('listed')` and the rest), so "only what visitors can see" is decided in one place. It is guarded by the existing `INTEL_ENGINE_API_KEY`, and answers 503 when that isn't set.
- **An empty content type never empties the index.** `@aazucena/api` returns `[]` when Strapi fails, so a type that comes back empty keeps its rows; zero entries overall aborts the sync. A genuinely deleted last entry of a type stays until it's removed by hand. The README says so.
- **The webhook reuses `X-API-Key`.** The `/knowledge` routes already require it, so no new secret is needed.
- **Old rows are backfilled, not re-embedded,** at boot: `voyage-3`, plus the visibility and URL worked out from the path. Every existing vector came from `voyage-3`.
- **The gate's own run builds the Qwen rows.** `POST /knowledge/sync?embedder=gateway` and the script both build rows for a model that isn't current, so the flip is a variable change with a full index already in place.
- **Six Strapi questions are drafts.** Their expected sources depend on the live content, so the live gate refuses to run until the owner fills them in. The 12 docs questions are exact.
- **Kimi K3.1 Pro shares the `default` role, and Qwen 3.8 Flash the `fast` role,** matched on price ($2/$10 next to Sonnet's $2/$10; $0.15/$0.47 next to Haiku's $0.10/$0.50). There's no new role. `ChatModel` gains `provider`, and `CLAUDE_MODELS` stays as a deprecated alias.
- **intel-engine's chat default becomes `anthropic/claude-haiku-5.5`,** the catalogue's fast model, replacing the retired `claude-haiku-4-5-20251001`. It's reached through the gateway with `langchain-openai` as the client.
- **A wider model is refused, never migrated.** `init_vector_store`'s old `TRUNCATE`-on-width-change is removed: it would have wiped the index on a model change. The 4B fallback gets its own migration plan only if the gate says so.
- **Database tests use a real pgvector container,** `pgvector/pgvector:0.8.1-pg16`, the CMS's Postgres 16 line. "Search never mixes models" is a SQL property that mocks can't show.
- **Smaller calls:** Qwen queries carry the instruction prefix; services link to `/#services`; doc titles come from the first heading; the source entry's `documentId` goes in metadata, per the spec.
