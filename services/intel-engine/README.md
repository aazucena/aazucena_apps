# 🧠 AAZUCENA_INTEL_ENGINE // Cognitive Processing Node

The primary intelligence orchestrator for the portfolio, using LangGraph and RAG (Retrieval-Augmented Generation) to power the "Agentic Brain."

## 🚀 Role

- **Agentic Brain:** Orchestrates 5 public expert nodes (Librarian, Sage, Architect, Chronicler, Navigator) via LangGraph.
- **Internal RAG:** Indexes the repo docs and the portfolio's public CMS content, and searches them with `pgVector`.
- **Telemetry Generation:** Emits detailed AI trajectories and token spend data to ClickHouse via `intel-bridge`.
- **System Sync:** Harmonizes prompts between Strapi CMS and LangSmith Hub.

## 🛠️ Tech Stack

- **Framework:** FastAPI / LangChain / LangGraph, Python 3.13 with exact pins (`requirements.in` compiled to `requirements.txt` with uv)
- **Chat models:** Vercel AI Gateway (`app/core/llm.py`, `ENGINE_CHAT_MODEL`)
- **Embeddings:** Voyage or the gateway, behind one interface (see Embeddings)
- **Vector DB:** PostgreSQL + `pgVector`
- **Observability:** LangSmith

## 📁 Key Files

- `app/core/brain.py`: The LangGraph state machine and expert registry.
- `app/core/llm.py`: The chat model, built on first use through the gateway.
- `app/services/embedder.py`: The `Embedder` interface and its two implementations.
- `app/services/indexer.py`: Document-to-vector synchronization.
- `app/services/strapi_source.py`: The Strapi sync.
- `app/services/retriever.py`: Vector search.
- `app/services/retrieval_gate.py`, `scripts/retrieval_gate.py`: The comparison gate.
- `app/services/librarian.py`: Retrieval of public CMS content for the brain.

## 📡 Endpoints

- `POST /brain/think`: Streaming SSE (Server-Sent Events) for AI reasoning.
- `GET|POST /knowledge/search`: Vector search over public rows only.
- `POST /knowledge/sync`: Re-indexes. See The Strapi sync for its parameters.
- `POST /brain/reaction`, `POST /brain/reaction/confirm`: Visitor reactions to an answer and the confirmed reading. Signed token, one JSON error body (`{"error", "detail"}` with an uppercase code), 2 KB cap. See Reactions.
- `POST /brain/sync`: Syncs local default prompts to LangSmith Hub.
- `GET /status`: Cognitive state and knowledge inventory UI.

The `/knowledge` and `/brain` routes need `X-API-Key: {INTEL_ENGINE_API_KEY}`.

## 📜 API contract

`openapi.json` is the committed contract for intel-engine's routes, generated from the app:

```bash
.venv-tests/bin/python export_openapi.py
```

`tests/test_openapi.py` fails when it no longer matches, so rerun the script and commit `openapi.json` with any route change. The live docs (`/docs`, `/redoc`, `/openapi.json`) are served only when `ENGINE_ENV=development`; production leaves it unset.

## ⚙️ Configuration

`.env.example` lists every variable the engine reads, one comment each; `tests/test_env_example.py` fails when the engine reads one the file lacks. Secrets come from the environment (Railway), never the repo.

The indexing scope for docs lives in `intel.config.json`:

```json
{
  "indexing": {
    "include": ["docs/**/*.md", "context/*.md"],
    "exclude": ["**/temp-**", "**/ARCHIVE/**"]
  }
}
```

- **Differential sync:** the engine hashes each file's content and skips unchanged ones for the current embedding model.
- **Docs source:** `GITHUB_REPO` set reads the repo from GitHub; unset reads `/app/data`. Markdown is indexed.

## Embeddings

`Embedder` (`app/services/embedder.py`) has `embed_documents`, `embed_query` and a `model_id`. Two implementations exist:

| `EMBEDDER` | Model                                                     | Needs                |
| ---------- | --------------------------------------------------------- | -------------------- |
| `voyage`   | `voyage-3` (the default until the gate passes)            | `VOYAGE_API_KEY`     |
| `gateway`  | `EMBEDDING_MODEL`, default `alibaba/qwen3-embedding-0.6b` | `AI_GATEWAY_API_KEY` |

Widths: `voyage-3` 1024, `alibaba/qwen3-embedding-0.6b` 1024, `alibaba/qwen3-embedding-4b` 2560, `alibaba/qwen3-embedding-8b` 4096. The `knowledge_items.embedding` column is `vector(1024)`, so the 4B and 8B models are refused when the embedder is built. Nothing migrates or truncates the column, because that would wipe the index on a model change. A wider model needs its own migration plan.

A reply with too few vectors or the wrong width is refused before any row is written. Qwen queries carry an instruction prefix; documents go in raw.

## Sources and visibility

Every row records its `embedding_model`, `visibility` and `url`. Search filters to the current model and, on every HTTP route and in the brain, to `public` rows. A guard test forbids `include_internal=True` anywhere in `app/`.

- **Internal docs:** anything under `docs/incidents/` or `docs/audits/`, `SECURITY.md`, any path with a `security` segment, and any file whose name has the word `security` split on `_`, `-` or `.` (`SECURITY_CHECKLIST.md`, `10-security-deployment.md`; not `securityless.md`), in any case. Internal rows are indexed but never returned.
- **Visibility at boot:** every boot recomputes the visibility of each docs row from its path, in SQL with no re-embedding, so a rule change never leaves a row public.
- **Doc links:** `https://github.com/{GITHUB_REPO}/blob/main/{path}`. With `GITHUB_REPO` unset, rows have no URL. A doc's title is its first heading.
- **Strapi rows:** all `public`, linked to the page a visitor sees: `/projects/{slug}`, the post's own URL, `/#services`, `/experiences/{slug}`, `/about`. An entry with no public page is not indexed.
- **Changed content:** when a file's content changes, rows from other models with an older hash are deleted, so stale text never lingers beside the new.
- **Citations:** Rin cites with `SOURCE: title (url)` and a fixed citation rule.
- **Chronicler and librarian:** the librarian reads the public index; the chronicler (journeys, awards, educations) reads published CMS rows only.

## The Strapi sync

The engine does not talk to Strapi. It fetches the portfolio's `GET /api/knowledge-export.json` with `X-API-Key: {INTEL_ENGINE_API_KEY}`. The portfolio builds the export from the same selectors the site uses, so "what a visitor can see" is decided in one place. The export answers 503 when `INTEL_ENGINE_API_KEY` is unset on the portfolio.

Safety rules:

- A failed fetch, a bad shape or zero entries changes nothing.
- A source type that comes back empty keeps its rows, because `@aazucena/api` returns `[]` when Strapi fails. A deleted last entry of a type therefore stays until you remove its rows by hand.
- `getServices` and `getAbout` return built-in defaults when Strapi fails. The export leaves those types out when it gets the defaults, so the rule above keeps their rows.
- The export reads projects and experiences with `{ fresh: true }`, past `@aazucena/api`'s 5-minute in-process cache, so a project hidden a minute ago is not re-indexed.
- Services are keyed by Strapi's `documentId`, which survives a re-publish.
- A title longer than 255 characters is cut to fit the column Strapi created.
- Two syncs of the same target never run at once: the second waits for the first. A docs sync and a Strapi sync may run together.
- `PORTFOLIO_URL` must be https, since the engine sends its key there. Plain http is allowed only for `localhost` and `127.0.0.1`.

`POST /knowledge/sync` takes:

- `target=docs|strapi|all` (default `all`).
- `embedder=voyage|gateway`: build rows for that embedder instead of the current one, so a new model's index exists before it becomes current.
- `force=true`: re-embed even when the hash is unchanged.

At boot the engine syncs docs, then Strapi. Each step is logged and never stops boot, and a docs failure (GitHub down) does not skip the Strapi sync. Strapi is skipped when `PORTFOLIO_URL` is unset.

## The comparison gate

`EMBEDDER` flips to `gateway` only when the gate says so. `tests/fixtures/retrieval_questions.json` holds 18 questions: 12 about the docs with exact expected sources, and 6 Strapi drafts the owner fills in from the export's keys.

`scripts/retrieval_gate.py` indexes the corpus with both models, searches each question for the top 5 chunks (what Rin receives), and scores:

- **hit@5:** the share of questions with an expected source in the top 5.
- **MRR:** the mean of 1 / rank of the first expected source.

The gate ranks by cosine distance alone, with no recency boost: every gateway row is indexed during the run, while Voyage's rows are older, and the boost would favour the fresh ones.

The rule: **switch** when the gateway model's hit@5 is no lower than Voyage's and its MRR trails by at most 0.05. Otherwise the verdict is **try-4b**: stay on Voyage and plan the migration for the 4B model.

The script refuses to run without `--confirm-live` (both APIs bill) and while any draft question remains. It never changes `EMBEDDER`.

## Reactions

`REACTION_SECRET` signs each answer's `reaction_token` (HMAC-SHA256 of the trajectory id). Leave it empty and the routes answer 503 `REACTIONS_OFF`, and the brain sends no token. The current reactions per answer and visitor live in Postgres (`app/services/reaction_store.py`, tables made at startup); each change also goes to analytics as ingest type `visitor_reaction`, which needs ClickHouse `V011`. Rules (a thumb replaces a thumb, five per answer, answers close after 24 h) are in `app/core/reactions.py`; limits are 30 changes a minute per answer, 60 an hour per visitor, 600 a minute overall, a 2 s lock wait and a 2 KB body. The reading and the streak line are in `app/core/reaction_reading.py`. Error codes are defined once as `ReactionCode` in `app/api/schemas.py`. Details: `docs/features/rin.md#reactions`.

## Tests

No network. `tests/conftest.py` sets placeholder keys. The db tests need a real pgvector database, since "search never mixes models" is a SQL property:

```bash
uv venv -p 3.13 .venv-tests
uv pip install -p .venv-tests/bin/python -r requirements.txt -r requirements-dev.txt

docker run -d --rm --name ie-pg -e POSTGRES_PASSWORD=test -p 55432:5432 pgvector/pgvector:0.8.1-pg16
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/postgres REQUIRE_DB_TESTS=1 \
  .venv-tests/bin/pytest -q
docker rm -f ie-pg
```

Without `TEST_DATABASE_URL` the db tests skip; with `REQUIRE_DB_TESTS=1` they fail instead.

## Owner runbook: retrieval and models cutover

1. **Set the new variables.** On intel-engine (Railway): `AI_GATEWAY_API_KEY` (before the deploy: the brain and a gateway embedder need it), `PORTFOLIO_URL`, and optionally `ENGINE_CHAT_MODEL`. `PORTFOLIO_URL` is the portfolio's exact canonical https origin, the one that answers without a redirect (check with `curl -s -o /dev/null -w '%{http_code}' {PORTFOLIO_URL}/api/knowledge-export.json`: 401 or 503, never 301, 307 or 308). The engine refuses plain http except for localhost. Leave `EMBEDDER` unset. The portfolio already has `INTEL_ENGINE_API_KEY`, which now also guards the export.
2. **Merge and deploy.** Before the merge, if no earlier runbook did it, turn off auto-deploy on the websocket service (step 1 of `services/websocket/README.md`): the merge must not deploy it. Boot backfills the old rows as `voyage-3`, recomputes docs visibility, and indexes docs and Strapi content with Voyage. Rin starts citing sources. The boot's Strapi sync fails, logged and harmless, if the portfolio export is not live yet. Once the portfolio deploy with the export is live on Vercel:
   - Run `POST /knowledge/sync?target=strapi` to index the CMS content.
   - Run `POST /knowledge/sync?target=docs&force=true` once, to give the legacy docs rows their headings as titles. It re-embeds the docs with Voyage, which costs cents. Visibility needs no sync: boot refreshes it.

   Both calls take the `X-API-Key: {INTEL_ENGINE_API_KEY}` header, for example `curl -X POST -H "X-API-Key: $INTEL_ENGINE_API_KEY" "{engine}/knowledge/sync?target=strapi"`.

3. **Add the Strapi webhook.** Strapi admin, Settings, Webhooks:
   - URL: `{engine}/knowledge/sync?target=strapi`
   - Header: `X-API-Key: {INTEL_ENGINE_API_KEY}`
   - Events: entry publish, unpublish, update and delete.
4. **Fill in the six draft Strapi questions** in `tests/fixtures/retrieval_questions.json` from the export's keys, commit them, merge to main and let Railway redeploy intel-engine. The script reads the file from the deployed image, so until then the service still has the drafts and the gate refuses to run. Alternative: run the gate from a local checkout with the production `DATABASE_URL` and keys set.
5. **On your go, run `python scripts/retrieval_gate.py --confirm-live`** on the intel-engine service (`railway ssh`). It embeds the corpus with both models, which costs cents, and prints hit@5, MRR and the verdict.
6. **Act on the verdict.**
   - **switch:** set `EMBEDDER=gateway` and redeploy. Confirm `/knowledge/search` returns results. On the Railway Postgres service, run `SELECT embedding_model, count(*) FROM knowledge_items GROUP BY 1` and check that the gateway model's count is close to Voyage's. Then run `DELETE FROM knowledge_items WHERE embedding_model = 'voyage-3'`. Before the delete, unsetting `EMBEDDER` returns to Voyage at once. After it, rolling back means unsetting `EMBEDDER` and letting boot re-embed the whole corpus with Voyage, which works only while `VOYAGE_API_KEY` is set and `voyageai` is installed. Then remove `VOYAGE_API_KEY`, and schedule the small follow-up that deletes `VoyageEmbedder` and `voyageai`; from then on, a rollback needs both back.
   - **try-4b:** stay on Voyage. Record the numbers in the spec. The 4B model needs its own column migration plan.
7. **Remove `ANTHROPIC_API_KEY` from Railway** once the deploy is healthy. Nothing in intel-engine reads it any more.

## 🔗 Integration

- **Source:** Reads documentation from GitHub (or `/app/data`), the portfolio's knowledge export, and `aazucena-db`.
- **Target:** Chat and gateway embeddings go to the Vercel AI Gateway; Voyage embeddings to Voyage until the cutover.
