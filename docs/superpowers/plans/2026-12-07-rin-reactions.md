# Rin Visitor Reactions Implementation Plan

> Built after the keeper plan (`docs/superpowers/plans/2026-12-07-rin-keeper-rag.md`). Execution (owner's choice): subagent-driven, stop after each task for the owner's go.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Visitors react to Rin's brain answers (quick row plus a device-aware emoji menu, stacking like Discord, or a big-emoji message); reactions are recorded only; Rin's next answer reads them back for the visitor to confirm, or, after an emoji-only streak, asks without guessing; once settled, Rin may react and use emojis; the visitor's statements become a separate visitor score on the Trajectories page.

**Architecture:** intel-engine owns every rule (token check, emoji check, stacking, limits, score, reading) in two small modules and one Postgres-backed route set; the brain adds reading, Rin's reaction and emotion to the keeper plan's JSON intent step and emits them as SSE events. The portfolio proxies reaction changes, carries the unread reactions and the visitor's context with the next message, and renders `@aazucena/ui` components. Every change is logged to a new ClickHouse table through the existing ingest route; analytics reads the visitor score and the public top-emoji list from it.

**Tech Stack:** FastAPI / LangGraph / Postgres / `regex` 2026.11.25 (already in `requirements.txt`) (intel-engine); Next.js 16 + ClickHouse (analytics); Astro API routes + AI SDK 7 data parts + React 19 (portfolio); React + CVA + Frimousse 0.4 + Storybook interaction tests (`@aazucena/ui`); pytest with `scripts/perf/fakes.py`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-rin-reactions-design.md` (owner-approved 2026-12-07; Figma drawn in the Avra file, Core kit and Patterns → Sheet 5).

## Global Constraints

- Tests never touch the network: fake models from `services/intel-engine/scripts/perf/fakes.py`; the portfolio's `no-network.ts` setup stays on; Storybook stories load Frimousse emoji data from a local fixture, never jsDelivr.
- One new dependency: `frimousse` in `packages/ui` (owner-approved 2026-12-07). Nothing else new.
- Reactions never change retrieval or the answer's content; Rin never answers a reaction on its own; Rin's reactions and emojis never touch the reward.
- Facts and statements stay apart: the reaction (visitor's), Rin's reading (Rin's), the confirmation (visitor's) are stored as separate records.
- In an emoji-only streak Rin offers no reading: the opening line is fixed in code: `I can't tell what {emojis} means on its own. Which is closer?`
- Rin has no pronouns and speaks as "I" and "me"; Aldrin is "he".
- `@aazucena/ui` components: CVA + `forwardRef` + `cn()`, Avra tokens only (`bg-panel`, `bg-state`, `border-rule`, `text-signal`, `rounded-control`, `h-control`, `micro-label`), every variation has a story with a play test, axe at `error`; a changeset (minor) and `pnpm --filter @aazucena/ui build:registry`.
- Placement (owner): reactions sit outside the bubble, under it; Rin's bar right-aligned to Rin's bubble; Rin's reaction right-aligned under the visitor's bubble, as the label `Rin reacted` then one chip (amendment 15); the picker opens upward inside the chat panel. Add button icon: `Smile` from `@aazucena/icons`.
- Memory-limited machine: one workspace at a time, `--concurrency=2`, one Docker service at a time, never touch `aazucena-*` containers, no Astro/Next/Storybook builds (Storybook tests run through `vitest` on the story files only).
- intel-engine: `.venv-tests/bin/pytest`; never create or recreate a venv; a schema change regenerates `services/intel-engine/openapi.json`.
- ClickHouse: a new `V011__*.sql` migration and a matching grant in `grants.sql`; never applied here (the owner runs `migrate.sh`).
- Commits: local, one concern each, emoji-first subject under 100 characters, explicit `git add <path>`, **no AI attribution lines of any kind**, never `--no-verify`, never push. Restore only by explicit path. Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json` or `apps/portfolio/.vitest/`.

## Decisions made while planning (my calls, for the owner to check)

1. **Emoji check uses the `regex` package, already a dependency** (`\X` graphemes, `\p{Extended_Pictographic}`), instead of the spec's generated Unicode table: same rule, no generator script to maintain.
2. **The engine computes the visitor score** on every change and sends it with the log row; analytics shows the latest score per trajectory. The rule lives in one place (Python), not again in SQL.
3. **The confirm call carries the reaction token too**, so a confirmation can't be posted against a guessed trajectory either.
4. **Visitor ids are hashed before analytics** (first 16 hex of SHA-256); the raw id stays in the engine's Postgres for limits only.
5. **Reactions are off without `REACTION_SECRET`:** the engine sends no token, `/api/brain` writes no `data-trajectory`, and the chat shows no reaction controls. Nothing breaks.
6. **The top list is proxied by the portfolio** (`GET /api/reaction/top`, 1 h cache, starter set on any failure), so the browser never calls analytics and no CORS or CSP change is needed.
7. **Rin's reaction and emotion come from the intent step** the keeper plan turns into JSON, so no extra model call.
8. **The big emoji is a `ChatBubble` variant** (`variant="emoji"`: no fill, border or padding; 48 px), matching Figma's `ChatMessage Content=BigEmoji`.

## Amendments after the keeper plan was built (2026-12-08)

The keeper plan added an edge line, a purpose question and a truth check after each answer. These amendments keep reactions from clashing with them.

9. **Code writes the reading line; the truth check skips it** (owner). The intent step's `reaction_reading` is streamed word for word as the answer's opening tokens (plus one blank line), the answer model is told not to repeat it, and `run_validator` strips it from the text it checks, as it does `EDGE_LINE`. Rin's reading is a statement about the visitor, never a claim from the record.
10. **Purpose first, reading waits** (owner). When `should_ask` is true on a turn that also carries a reaction, the brain sends `purposes` and no `reaction_reading`; the reactions stay unread. The chat marks reactions read only when a `data-reaction-reading` part arrives, and sends the unread reactions of the most recent Rin answer that has any, so a purpose-question turn in between doesn't lose them.
11. **The emoji-only streak turn is code text too** (my call). On `context == "emoji_only"` the brain sends no `purposes`, appends no `EDGE_LINE`, and skips the truth check, recording it as skipped `"emoji_only"` (the same way keeper records `"asking"`); `COMPLETED` comes with no flag and no unchecked event.
12. Task 4's timing check compares against the keeper plan's 616 ms first token.
13. **Only a single emoji expands** (owner, 2026-12-09). A visitor message of exactly one emoji (one grapheme: `😂`, `👍🏽`, `👨‍👩‍👧`) renders as the big emoji (`ChatBubble variant="emoji"`); two or three emojis render in a normal visitor bubble. My call: messages of 1–3 emojis are still recorded as reactions and still count toward the streak; only the display differs.
    - Task 8: `reaction-state.ts` gains `bigEmoji(text: string): string | null` (the emoji when `emojiOnly(text)` has exactly one entry, else `null`). Tests: `"😂"` → `"😂"`, `"👍🏽"` → `"👍🏽"`, `"👨‍👩‍👧"` → `"👨‍👩‍👧"`, `" 😂 "` → `"😂"`, `"😂😂"` → `null`, `"🤔 😂"` → `null`, `"😂 lol"` → `null`.
    - Task 9: `variant="emoji"` (with `aria-label` "Sent <emoji>") only when `bigEmoji(text)` is set; the test "an emoji-only visitor message renders without a bubble fill" becomes `a single emoji renders as the big emoji` and `two emojis render as a normal bubble`.
    - Task 6: keep `BigEmoji` (a single `😂`) and add a `TwoEmojis` story (`🤔😂` in a default user bubble).
14. **Figma first, before Task 1** (owner, 2026-12-09). Add `Collapsed // two emojis, normal bubble` beside `Collapsed // emoji-only streak` in Sheet 5 (dark and light), an expanded-panel pair (single big emoji, two emojis in a bubble), and a `ChatMessage` description saying `Content=BigEmoji` is for exactly one emoji. Task 1 starts after the owner's go on the frames.

15. **Clearer reaction look** (owner, 2026-12-09, after reviewing the Figma frames; drawn in the Avra file).
    - **No counts.** A visitor sees only their own reactions, one of each emoji, so chips never show a number. `ReactionChip` has no `count` prop.
    - **One chip style.** An unselected chip is an outline with no fill (`border-rule`); a selected chip has the signal tint (`bg-signal-faint border-signal-line`). The quick row is unselected chips; the visitor's reactions, live or read-only, are selected chips.
    - **The reading sits on its own line.** In one bubble: the reading line, the `ChoicePrompt`, then the rest of the answer. This matches the event order, because `reaction_reading` arrives before the first answer token. Figma's `ChatBubble` gained an optional `After extra` text for this.
    - **Each chip says what happens to it.** No line under the chips (owner, 2026-12-09: it read awkwardly). Hovering or focusing a chip shows the library `Tooltip`, in Rin's voice: 👍/👎 `Rates my answer. I won't ask about it.`; every other emoji `I'll ask what you meant in my next reply.` Task 9 test: `each chip explains what happens to it` (on focus, a thumb shows the rating line and 😂 shows the asking line).
    - **Rin's reaction.** Under the visitor's bubble, right-aligned: `Rin reacted` (12 px, muted) then one unselected chip. Task 9 test: `Rin's reaction is labelled and right-aligned`.
    - `ReactionBar` hugs its chips (no fixed width), so it lines up with the bubble's right edge.

16. **The tooltip gets a pointer** (owner, 2026-12-09: "if it's a tooltip, why doesn't it have a pointer?"). Figma's `Tooltip` gained `Pointer=None/Top/Bottom`; the pointer is filled like the box and drawn over its border. In code, `TooltipContent` gains an optional `arrow` (Task 5); the chip tooltips use it, and other tooltips stay as they are. The owner also chose Figma's panel look over the code's solid `bg-primary` fill for every tooltip, so the analytics tooltips change look too: check them in the Task 5 owner look.

17. **Error codes and abuse limits** (owner, 2026-12-09: "error codes for rate limiting and anything that applies against security threats like DDoSing"). Three layers. Vercel's automatic DDoS mitigation already covers the edge on every plan; per-IP limits are Vercel WAF `rate_limit` rules (Task 10 runbook); the engine adds its own codes and a global ceiling, because `visitor_id` is made in the browser and rotating it defeats per-visitor limits. Built as Task 2b. Owner choices: answers close to reactions after **24 h**; WAF rules cover `/api/reaction*`, `/api/brain` and `/api/chat`. My calls: global ceiling 600 changes per minute across all visitors; lock wait 2 s; engine body cap 2 KB.

18. **At the cap, the reason moves into a tooltip** (owner, 2026-12-10, Task 5 look: the row label "looks too invasive"). No text beside the bar. The add button stays in place, looks disabled (dashed, muted), stays focusable through `aria-disabled`, and its `Tooltip` with `arrow` says `You can add up to 5. Remove one to add another.` Figma: the note is removed from both `ReactionBar` AtCap variants, and `ReactionBar / AtCap / hover` examples sit next to the set on both boards. The picker look ("I expect to see sets of emojis") is Task 6: its Picker Opens and chat stories use the real `EmojiPicker`, opening upward with room, and the owner reviews them before Task 6 commits.

## Review Focus

1. **A forged or reused token** (guessed `brain_` id, token for another trajectory, empty token): 403 and nothing recorded, for change and confirm. → Task 2, `test_bad_token_records_nothing`.
2. **Compound emojis and junk:** 👨‍👩‍👧, 🇨🇦 and 👍🏽 are one valid reaction each; `"a"`, `"👍👍"`, `""`, one grapheme over 32 bytes and `"<b>"` are refused. → Task 1, `test_reaction_validation`.
3. **Engine down or secret unset:** the reaction call fails, the chip reverts, the answer is untouched, and with no secret no controls show. → Task 8, `reverts the chip when the engine refuses`; Task 7, `writes no trajectory part without a token`.
4. **History reloaded from `localStorage`:** older answers are read-only and their reactions are never sent for reading. → Task 9, `never sends reactions on reloaded answers`.
5. **Fast double clicks** (add, add; add, remove, add): the stored set ends consistent and the limit counts real changes only. → Task 2, `test_repeated_changes_are_idempotent`.

---

### Task 1: Reaction rules and the answer's token (intel-engine)

**Files:**

- Create: `services/intel-engine/app/core/reactions.py`
- Modify: `services/intel-engine/app/core/brain.py` (`final_response` payload)
- Test: `services/intel-engine/tests/test_reactions.py`; add to `tests/test_brain_streaming.py`

**Interfaces:**

- Produces, in `app/core/reactions.py`:
  - `MAX_REACTIONS = 5`, `MAX_CHANGES_PER_HOUR = 60`, `MAX_EMOJI_BYTES = 32` (ruling 2026-12-09: 👨‍👩‍👧 is 18 bytes; 🏴󠁧󠁢󠁳󠁣󠁴󠁿 is 28), `THUMBS = ("👍", "👎")`.
  - `is_valid_reaction(emoji: str) -> bool`: exactly one grapheme (`regex.findall(r"\X", s)`), UTF-8 length ≤ 32, and it contains at least one `\p{Extended_Pictographic}` or is a flag (two `\p{Regional_Indicator}`); a thumb with a skin tone or U+FE0F counts as its base, and a visitor holds at most one thumb: adding any thumb removes every other thumb (ruling 2026-12-09); the score counts toned thumbs too.
  - `apply_change(current: tuple[str, ...], emoji: str, action: Literal["add", "remove"]) -> ChangeResult`, frozen dataclass `(emojis: tuple[str, ...], changed: bool, error: str | None)`: add of a present emoji or remove of an absent one → `changed=False`; adding 👍 removes 👎 and the reverse; a sixth add → `error="cap"`, unchanged.
  - `visitor_score(emojis: tuple[str, ...], tones: tuple[Literal["positive", "neutral", "negative"], ...]) -> float | None`: average of +1 per 👍, −1 per 👎, and +1/0/−1 per tone; `None` when both are empty.
  - `reaction_secret() -> str | None` (env `REACTION_SECRET`, empty → `None`); `sign(trajectory_id: str) -> str | None` (hex HMAC-SHA256, `None` without a secret); `verify(trajectory_id: str, token: str) -> bool` (`hmac.compare_digest`; `False` without a secret).
  - `hash_visitor(visitor_id: str) -> str`: first 16 hex characters of SHA-256.
- `final_response` data gains `"reaction_token": sign(trajectory_id)` (key present, value `None` without a secret).

- [ ] **Step 1: Write the failing tests** in `test_reactions.py`:
  - `test_reaction_validation`: valid: `"👍"`, `"🤔"`, `"👨‍👩‍👧"`, `"🇨🇦"`, `"👍🏽"`; invalid: `""`, `"a"`, `"👍👍"`, `"<b>"`, `"1"`, one grapheme over 32 bytes.
  - `test_add_remove_and_noop`: add 🤔 to `()` → `("🤔",)`, changed; add again → unchanged; remove 💡 → unchanged.
  - `test_thumbs_cancel`: `("👎", "🤔")` add 👍 → `("🤔", "👍")`.
  - `test_cap`: five emojis then a sixth → `error == "cap"`, emojis unchanged; removing one then adding works.
  - `test_visitor_score`: `(("👍",), ())` → 1.0; `(("👎", "🤔"), ("positive",))` → 0.0; `(("🤔",), ())` → `None`; `((), ("neutral",))` → 0.0.
  - `test_sign_and_verify`: with `REACTION_SECRET=s`, `verify(id, sign(id))` is true, another id is false, `""` is false; without the secret `sign` is `None` and `verify` false.
  - `test_hash_visitor_is_stable_and_short`.
  - `test_shared_cases`: every row of a new `tests/fixtures/reaction_cases.json` (`[{ "current": [...], "emoji", "action", "expect": [...] | "cap" }]`, at least 8 rows covering add, no-op, remove, cancel and cap) passes; Task 8's portfolio test reads the same file.
- [ ] **Step 2: Add** `test_final_response_carries_reaction_token` (secret set → 64 hex characters; unset → `None`) to `test_brain_streaming.py`.
- [ ] **Step 3: Run, expect failure** — `cd services/intel-engine && .venv-tests/bin/pytest -q tests/test_reactions.py tests/test_brain_streaming.py`.
- [ ] **Step 4: Implement**, run, expect pass, then the whole suite.
- [ ] **Step 5: Mutation proof:** drop the 👍/👎 cancel → `test_thumbs_cancel` fails; restore.
- [ ] **Step 6: Commit:** `✨ feat(intel-engine): add reaction rules and sign each answer for reactions`.

### Task 2: Record reactions and confirmations (intel-engine)

**Files:**

- Create: `services/intel-engine/app/services/reaction_store.py`, `services/intel-engine/app/api/reactions.py`
- Modify: `services/intel-engine/app/api/schemas.py`, `app/api/router.py` (mount under the `X-API-Key` router), `main.py` (`ensure_reaction_tables()` in `lifespan`, after the DB is reachable), `app/core/rl_agent.py` (`_send_visitor_reaction`), `openapi.json`
- Test: `services/intel-engine/tests/test_reaction_store_db.py` (`pytestmark = pytest.mark.db`), `services/intel-engine/tests/test_reaction_api.py` (store faked)

**Interfaces:**

- Consumes: everything in Task 1.
- Tables (`CREATE TABLE IF NOT EXISTS`, same style as `init_vector_store`): `visitor_reactions (trajectory_id text, visitor_id text, emoji text, added_at timestamptz default now(), primary key (trajectory_id, visitor_id, emoji))`; `visitor_reaction_changes (id bigserial primary key, visitor_id text, at timestamptz default now())` with an index on `(visitor_id, at)`; `visitor_reading_confirmations (trajectory_id text, visitor_id text, meaning text, tone text, at timestamptz default now(), primary key (trajectory_id, visitor_id))`.
- `ReactionStore` with `async current(trajectory_id, visitor_id) -> tuple[str, ...]`, `async changes_last_hour(visitor_id) -> int`, `async apply(trajectory_id, visitor_id, result: ChangeResult) -> None` (one transaction: replace the set, insert one change row only when `result.changed`), `async confirm(trajectory_id, visitor_id, meaning, tone) -> None` (upsert), `async tones(trajectory_id, visitor_id) -> tuple[str, ...]`.
- Schemas: `ReactionChangeRequest {trajectory_id: str (max 64, pattern ^[A-Za-z0-9_]+$), reaction_token: str (max 128), visitor_id: str (max 64), emoji: str (max 32), action: Literal["add","remove"]}`; `ReactionConfirmRequest {trajectory_id, reaction_token, visitor_id, meaning: str (1–100, single line), tone: Literal["positive","neutral","negative"]}`; response `{emojis: list[str], visitor_score: float | None}`.
- Routes: `POST /brain/reaction`, `POST /brain/reaction/confirm`. Order: token (403 `"bad token"`), emoji (422 `"bad emoji"`), limit (429 `"too many changes"` when `changes_last_hour ≥ 60` and the change would count), cap (409 `"cap"`), then apply. Without a secret: 503 `"reactions off"`.
- Telemetry, after each applied change or confirm: `rl_agent._send_visitor_reaction(trajectory_id, visitor_hash, emoji, action, meaning, tone, score)` posting `{"type": "visitor_reaction", ...}` through `_schedule`; a confirm also sends `_send_step(trajectory_id, 100, {...}, "VISITOR_REACTION_CONFIRMED", score or 0.0, ...)` (step index 100 keeps it apart from the answer's steps).

- [ ] **Step 1: Write the failing store tests** (local pgvector container, as P3 Task 3): apply then current; `test_repeated_changes_are_idempotent` (add, add, remove, add → one row; three change rows); `changes_last_hour` ignores rows older than an hour (insert with `now() - interval '2 hours'`); confirm upserts.
- [ ] **Step 2: Write the failing API tests** (`TestClient`, valid key, faked store and `rl_agent`): `test_bad_token_records_nothing` (forged, other trajectory's, empty → 403 for both routes; store untouched); `test_bad_emoji_is_422`; `test_sixth_reaction_is_409`; `test_rate_limit_is_429` (store reports 60); `test_change_sends_one_log_row_with_hashed_visitor` (no raw id in the payload); `test_confirm_records_step_and_score`; `test_reactions_off_without_secret` (503); `test_routes_need_the_api_key` (401).
- [ ] **Step 3: Run, expect failure**, **implement**, regenerate `openapi.json`, **run, expect pass**, then the whole suite with and without `TEST_DATABASE_URL`. Remove the container.
- [ ] **Step 4: Mutation proof:** skip `verify` → `test_bad_token_records_nothing` fails; restore.
- [ ] **Step 5: Commit as two concerns:** `✨ feat(intel-engine): store visitor reactions and reading confirmations`; `✨ feat(intel-engine): add the reaction and confirm routes`.

### Task 2b: Error codes and abuse limits on the reaction routes (intel-engine)

**Files:**

- Modify: `services/intel-engine/app/core/reactions.py` (token v2 and `check_token`), `app/api/reactions.py`, `app/services/reaction_store.py`, `app/api/deps.py` (401 body), `main.py` (exception handlers scoped to the reaction routes), `openapi.json`
- Test: `services/intel-engine/tests/test_reaction_errors.py`; update `tests/test_reactions.py`, `tests/test_reaction_api.py`, `tests/test_reaction_store_db.py`

**Interfaces:**

- Consumes: Task 1 and Task 2 as built.
- Every error (codes in SCREAMING_SNAKE_CASE, owner 2026-12-10) from `POST /brain/reaction` and `POST /brain/reaction/confirm` has the body `{"error": "<code>", "detail": "<short text>"}`, never visitor input echoed back:

| Status | `error`             | When                                                                                        | Header                                                                       |
| ------ | ------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 401    | `BAD_KEY`           | missing or wrong `X-API-Key`                                                                |                                                                              |
| 403    | `BAD_TOKEN`         | token fails the HMAC check (empty, forged, other trajectory)                                |                                                                              |
| 410    | `ANSWER_CLOSED`     | token valid but issued more than `REACTION_WINDOW_S = 86_400` ago                           |                                                                              |
| 413    | `TOO_LARGE`         | body over `MAX_BODY_BYTES = 2048` (by `Content-Length` or bytes read)                       |                                                                              |
| 415    | `NOT_JSON`          | `Content-Type` is not `application/json`                                                    |                                                                              |
| 422    | `BAD_INPUT`         | any schema or emoji failure (no field-level detail)                                         |                                                                              |
| 409    | `CAP`               | a sixth reaction                                                                            |                                                                              |
| 429    | `TOO_MANY_CHANGES`  | the visitor's hourly limit                                                                  | `Retry-After`: seconds until their oldest change in the hour expires (min 1) |
| 503    | `OVERLOADED`        | more than `GLOBAL_CHANGES_PER_MINUTE = 600` changes across all visitors in the last 60 s    | `Retry-After: 60`                                                            |
| 503    | `REACTIONS_OFF`     | no `REACTION_SECRET`                                                                        |                                                                              |
| 503    | `STORE_UNAVAILABLE` | Postgres unreachable or a query fails                                                       | `Retry-After: 30`                                                            |
| 503    | `STORE_BUSY`        | the visitor's advisory lock waited over `LOCK_TIMEOUT_MS = 2000` (`SET LOCAL lock_timeout`) | `Retry-After: 2`                                                             |
| 500    | `INTERNAL`          | anything else                                                                               |                                                                              |

- Check order: 413/415 (before parsing) → 401 → 503 `REACTIONS_OFF` → 422 → 403 → 410 → (in the locked transaction) 503 `OVERLOADED` → 429 → 409 → apply. No-ops still return 200 and are never limited.
- Token v2: `sign(trajectory_id)` returns `"<issued_at_unix>.<hex HMAC-SHA256 over '<trajectory_id>.<issued_at>'>"`; `check_token(trajectory_id, token, now=None) -> Literal["ok", "bad", "expired"]`; `verify(trajectory_id, token) -> bool` stays and is `check_token(...) == "ok"` (Task 4 drops a reaction on anything else). A token with a future issue time more than 60 s ahead is `"bad"`.
- The global ceiling counts rows in `visitor_reaction_changes` from the last 60 s (the confirm path already writes there); add an index on `(at)`.
- The 401 change touches only the shared key dependency's error body; other routes keep their status codes.

- [ ] **Step 1: Write the failing tests** in `test_reaction_errors.py`: one test per row of the table asserting status, `error`, the header where listed, and that nothing was recorded; `test_error_bodies_never_echo_input` (a 422 for a meaning containing `<script>` has no `<script>` in the body); `test_expired_token_is_410_and_future_token_is_403` (freeze `now`); `test_overloaded_counts_all_visitors` (601 change rows in the last minute from different visitor ids → 503); `test_store_busy_on_lock_timeout` (DB test: hold one visitor's lock in a second connection → the change returns 503 `STORE_BUSY` within ~2 s); `test_store_unavailable_when_db_down` (store raises a connection error → 503, `Retry-After: 30`).
- [ ] **Step 2: Run, expect failure**; **implement**; regenerate `openapi.json`; **run, expect pass**, then the whole suite with and without `TEST_DATABASE_URL` (throwaway container on port 55432, removed after).
- [ ] **Step 3: Mutation proof:** skip the expiry check → `test_expired_token_is_410_and_future_token_is_403` fails; restore.
- [ ] **Step 4: Commit as three concerns:** `✨ feat(intel-engine): add issue times to reaction tokens and close answers after 24 hours`; `🛡️ feat(intel-engine): add a global reaction ceiling, lock timeout and store errors`; `♻️ refactor(intel-engine): give the reaction routes one error body with stable codes`.

### Task 3: Reaction log, visitor score and top list (ClickHouse, analytics)

**Files:**

- Create: `services/clickhouse/migrations/V011__visitor_reactions_log.sql`
- Modify: `services/clickhouse/migrations/grants.sql`, `apps/analytics/src/app/api/ingest/route.ts` (and its payload type), `apps/analytics/src/app/api/stats/trajectories/route.ts`, `apps/analytics/src/app/(dashboard)/ai/trajectories/page.tsx`, `apps/analytics/src/proxy.ts` (`ALWAYS_PUBLIC`)
- Create: `apps/analytics/src/app/api/stats/reactions/top/route.ts`
- Test: `apps/analytics/src/app/api/ingest/__tests__/visitor-reaction.test.ts`, `apps/analytics/src/app/api/stats/reactions/top/__tests__/route.test.ts`, add to `apps/analytics/src/__tests__/proxy.test.ts`; the ClickHouse migration test in `services/clickhouse/tests` (follow how V010 is checked)

**Interfaces:**

- Table: `analytics.visitor_reactions_log (at DateTime64(3) DEFAULT now64(3), trajectory_id String, visitor_hash String, emoji String, action LowCardinality(String), meaning String, tone LowCardinality(String), score Nullable(Float32)) ENGINE = MergeTree ORDER BY (trajectory_id, at)`; `GRANT INSERT ON analytics.visitor_reactions_log TO telemetry_ingest;` in V011 and `grants.sql`.
- Ingest `case 'visitor_reaction'`: validates `action ∈ {add, remove, confirm}`, `emoji` ≤ 32 characters, `visitor_hash` 16 hex, `meaning` ≤ 100, `tone ∈ {"", positive, neutral, negative}`, `score` null or in [−1, 1]; anything else → 400 and no insert. No enrichment fields (no IP, no geo) are stored for this type.
- Trajectories list gains `visitorScore: number | null` = `argMax(score, at)` over non-null scores per trajectory (LEFT JOIN subquery); the page shows `V +0.50` or `V —` beside the fixed `R` total.
- `GET /api/stats/reactions/top` → `{ emojis: Array<{ emoji: string; count: number }> }`: `action = 'add'`, last 30 days, top 8 by count; header `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`; on a ClickHouse error, `{ emojis: [] }` with status 200. Path added to `ALWAYS_PUBLIC`.

- [ ] **Step 1: Write the failing tests:** ingest inserts one row into `analytics.visitor_reactions_log` with no `ip_address`; rejects a bad tone, a 33-character emoji and a score of 2; top route returns at most 8, sends the cache header, and returns `[]` when the client throws; proxy lets `/api/stats/reactions/top` through without a session while `/api/stats/trajectories` still needs one; trajectories route maps `visitorScore` (null when absent).
- [ ] **Step 2: Run, expect failure** — `pnpm --filter analytics exec vitest run <the files>`.
- [ ] **Step 3: Implement**, write V011 and the grant; run the ClickHouse migration test the way V010's is run.
- [ ] **Step 4: Run, expect pass**, then `pnpm --filter analytics test` and `pnpm --filter analytics exec tsc --noEmit`, and `pnpm --filter @aazucena/design-system exec vitest run src/__tests__/analytics-token-usage.test.ts`.
- [ ] **Step 5: Mutation proof:** drop the tone check → the bad-tone test fails; restore.
- [ ] **Step 6: Commit as three concerns:** `🗃️ feat(clickhouse): add the visitor reactions log`; `✨ feat(analytics): ingest visitor reactions and show the visitor score`; `✨ feat(analytics): serve the public top reactions list`.

### Task 4: Rin reads reactions, and reacts once settled (intel-engine brain)

**Files:**

- Create: `services/intel-engine/app/core/reaction_reading.py`
- Modify: `app/core/keeper.py` (`INTENT_FORMAT_RULES` gains the new fields; `parse_intent` returns them), `app/core/brain.py` (`AgentState`, `node_analyze_intent`, `node_generate_response`, `process_query`), `app/api/schemas.py`, `app/api/brain.py`, `scripts/perf/fakes.py` (settable intent JSON already exists from the keeper plan), `openapi.json`
- Test: `services/intel-engine/tests/test_reaction_reading.py`, `services/intel-engine/tests/test_brain_reactions.py`

**Interfaces:**

- Consumes: `is_valid_reaction`, `verify`, `sign` (Task 1); `with_rules`, `parse_intent`, `answer_rules` (keeper plan Task 4); the `purposes` event pattern.
- `BrainQueryRequest` gains `reaction: ReactionContext | None` (`{trajectory_id, reaction_token, emojis: list[str] (1–5, each valid), answer_excerpt: str (≤ 500)}`), `context: Literal["worded", "emoji_only"] = "worded"`, `reading_settled: bool = False`. An invalid token drops `reaction` silently (logged), never 4xx, so a stale page still gets an answer.
- `reaction_reading.py`:
  - `Meaning` frozen dataclass `(text: str, tone: Literal["positive","neutral","negative"])`; `MAX_MEANINGS = 3`; meaning text 1–100 characters, single line.
  - `READING_RULES: str` — appended to the intent rules only when a reaction is attached: return `"reaction_reading"` (one sentence in Rin's voice naming the emoji(s), or `null` when `context` is `emoji_only`) and `"reaction_meanings"` (2–3 `{text, tone}`), reading the reactions against the excerpt.
  - `RIN_REACTION_RULES: str` — added only when `reading_settled` and `context == "worded"`: may return `"rin_reaction"` (one emoji or `null`, expressing how Rin received the message, never praise to please, never sad at a 👎).
  - `EMOJI_VOICE_RULE: str` — added to the answer rules only when `reading_settled`: at most two emojis, never in place of words, never to soften a correction.
  - `STREAK_LINE = "I can't tell what {emojis} means on its own. Which is closer?"`; `streak_line(emojis: list[str]) -> str`.
  - `parse_reading(data: dict) -> ReadingResult` `(reading: str | None, meanings: tuple[Meaning, ...], rin_reaction: str | None, emotion: str | None)`: drops invalid meanings, an invalid emoji, and an emotion outside `RIN_EMOTIONS`.
  - `RIN_EMOTIONS: tuple[str, ...]` (the 22 names), with a test that reads `packages/constants/src/rin.ts` and compares.
- The intent JSON also always gains `"emotion"` (one of `RIN_EMOTIONS` or `null`), so the brain path gets a face.
- Events, all before the first `token`:
  - `reaction_reading`: `{"trajectory_id": <earlier>, "reaction_token": <earlier>, "mode": "reading" | "no_reading", "reading": str | null, "meanings": [{"text","tone"}]}` — only when a valid reaction is attached and at least two meanings survive; a `READ_REACTION` step (reward 0.0) on the new trajectory records the earlier id, the emojis, the mode, the reading and the meanings.
  - `emotion`: `{"emotion": str}` when valid.
  - `rin_reaction`: `{"emoji": str}` when allowed and valid.
- **Emoji-only streak:** when `context == "emoji_only"`, the brain skips `generate_response`; it streams `streak_line(emojis)` as the whole answer text (tokens, then `final_response`) where `emojis` are the attached reaction's, or the visitor's own message when nothing is attached (first message, no earlier answer); `mode` is `no_reading`; no `rin_reaction`, no flags step changes.
- **With words:** code streams `reading` word for word as the first tokens, then `\n\n`, then the answer; the answer rules tell the model the reading is already shown and not to repeat it; `run_validator` strips the reading text from the checked response (amendment 9); `answer_rules` gains `EMOJI_VOICE_RULE` when `reading_settled`.
- **Purpose first** (amendment 10): when `should_ask` is true, no `reaction_reading` event, no reading tokens, no `READ_REACTION` step; the purpose question runs as keeper defines it.
- **Streak turn** (amendment 11): no `purposes`, no `EDGE_LINE`, truth check skipped as `"emoji_only"`.

- [ ] **Step 1: Write the failing unit tests** in `test_reaction_reading.py`: `parse_reading` keeps 2–3 clean meanings, drops a bad tone, a 101-character meaning, an invalid `rin_reaction` and an unknown emotion; `streak_line(["🤔", "😂"])` equals the fixed string with `🤔😂`; `RIN_EMOTIONS` matches `rin.ts`.
- [ ] **Step 2: Write the failing brain tests** in `test_brain_reactions.py` (fake intent JSON):
  - `test_reading_comes_before_the_first_token`: valid reaction, two meanings → one `reaction_reading` (mode `reading`, earlier id and token) before any `token`; the answer prompt contains the reading rule; a `READ_REACTION` step names the earlier trajectory.
  - `test_bad_token_drops_the_reaction`: no `reaction_reading`, the answer streams.
  - `test_emoji_only_streak_asks_without_reading`: `context="emoji_only"` → `mode == "no_reading"`, `reading is None`, the answer text equals `streak_line(...)`, the fake answer model is never called.
  - `test_emoji_only_first_message`: no reaction attached, query `"😂"`, `context="emoji_only"` → answer text is `streak_line(["😂"])`, no `reaction_reading`.
  - `test_rin_reacts_only_once_settled`: `reading_settled=False` → no `rin_reaction` even when the fake returns one; `True` and worded → one `rin_reaction`; the answer prompt contains `EMOJI_VOICE_RULE` only when settled.
  - `test_invalid_rin_reaction_is_dropped`: fake returns `"ok"` → no event.
  - `test_emotion_event_on_the_brain_path`: valid emotion → one `emotion` event; `"furious"` → none.
  - `test_old_intent_reply_still_answers`: plain-text intent reply with a reaction attached → no reading, no crash, `COMPLETED` last.
  - `test_reading_opens_the_answer_verbatim_and_is_never_flagged`: the answer text starts with the event's `reading` exactly; the fake checker returns the reading sentence as a flag → no `flag` event; the checker's prompt doesn't contain the reading.
  - `test_purpose_question_holds_the_reading`: reaction attached and the intent returns 2 candidate purposes → one `purposes` event, no `reaction_reading`, no `READ_REACTION` step.
  - `test_streak_turn_skips_edge_line_purposes_and_check`: `context="emoji_only"` with far docs and 2 candidate purposes → no `purposes`, the answer doesn't contain `EDGE_LINE`, the checker isn't called, the skipped step records `"emoji_only"`, `COMPLETED` last.
- [ ] **Step 3: Run, expect failure**, **implement**, regenerate `openapi.json`, **run, expect pass**, then the whole suite; rerun `scripts/perf/brain_timing.py` (time to first token must match the keeper plan's 616 ms when no reaction is attached).
- [ ] **Step 4: Mutation proof:** let `rin_reaction` through when not settled → `test_rin_reacts_only_once_settled` fails; restore.
- [ ] **Step 5: Commit as two concerns:** `✨ feat(intel-engine): read visitor reactions back and ask after an emoji-only streak`; `✨ feat(intel-engine): let Rin react and show emotion once a reading is settled`.

### Task 5: `ReactionChip`, `ReactionBar`, `ChoicePrompt` and the Tooltip pointer (`@aazucena/ui`)

**Files:**

- Create: `packages/ui/src/components/ui/reaction-chip.tsx`, `reaction-bar.tsx`, `choice-prompt.tsx`; export from `packages/ui/src/components/ui/index.ts`
- Create: `apps/storybook/stories/components/reaction-chip.stories.tsx`, `reaction-bar.stories.tsx`, `choice-prompt.stories.tsx`
- Modify: `packages/ui/src/components/ui/tooltip.tsx` (pointer and fill, amendment 16); add stories to the existing tooltip story file in `apps/storybook/stories/components/` (find it with `grep -l "ui/tooltip" apps/storybook/stories/components/*.stories.tsx`)
- Create: `.changeset/<name>.md` (`@aazucena/ui` minor)

**Interfaces (props mirror the Figma variant names):**

- `ReactionChip`: `{ emoji: string; selected?: boolean; size?: "sm" | "md"; onToggle?: (emoji: string) => void; disabled?: boolean }` + button props; renders `<button type="button" aria-pressed={selected} aria-label="<emoji> reaction">`.
- `ReactionAdd` (exported from `reaction-bar.tsx`): `{ disabled?: boolean; disabledReason?: string; size? }`, shows `+` and `Smile` from `@aazucena/icons`, `aria-label="Add reaction"`; disabled at the cap: it stays focusable (`aria-disabled`, clicks ignored) and its pointer tooltip says `You can add up to 5. Remove one to add another.` on hover or focus; no text in the row (amendment 18).
- `ReactionBar`: `{ variant?: "default" | "bubble"; reactions: Array<{ emoji: string; selected: boolean }>; quick: string[]; max?: number (default 5); readOnly?: boolean; align?: "start" | "end"; onToggle: (emoji: string) => void; renderPicker?: (props: { onSelect: (emoji: string) => void; close: () => void }) => React.ReactNode }`. States: empty (quick row only), with reactions, at cap (add disabled with reason), read-only (chips without buttons, no quick row, no add). `bubble` = bare row of `sm` chips, no fill or rule; `align="end"` right-aligns. The add button toggles `renderPicker` in the library `Popover` (`side="top"`).
- `ChoicePrompt`: `{ text: string; label?: string; choices: Array<{ id: string; label: string }> (2–3); chosenId?: string; onChoose: (id: string) => void }`; chosen state disables the others and marks the chosen one `aria-pressed`.
- `TooltipContent` gains `arrow?: boolean` (default `false`): renders `TooltipPrimitive.Arrow` filled like the box (`fill-panel-raised`), with the rule colour on its two slanted edges only, so the box border shows no seam under it (a custom SVG through `asChild` is fine). The default variant's fill changes from `bg-primary text-primary-foreground` to `bg-panel-raised text-foreground border border-rule`, matching Figma.
- No fetching, no reward logic: data in through props, choices out through callbacks.

- [ ] **Step 1: Write the stories first, with play tests** (Gold Standard: JSDoc, `autodocs`, `interaction-test` tag, `argTypes` with `table.category`), one story per variation: chip sm/md × default/selected; bar empty, with reactions, at cap, read-only, `bubble` aligned end; prompt 2 and 3 choices, chosen. Play tests: Tab reaches each chip and the add button; Enter and Space call `onToggle`; the cap story's add button is disabled and its reason visible; read-only exposes no buttons; clicking a choice calls `onChoose` with its id; a `Tooltip` story with `arrow` on a `ReactionChip`: focus opens it and the arrow element is present, and without `arrow` it is absent.
- [ ] **Step 2: Run, expect failure** — `cd apps/storybook && pnpm exec vitest run stories/components/reaction-chip.stories.tsx stories/components/reaction-bar.stories.tsx stories/components/choice-prompt.stories.tsx` (imports don't resolve).
- [ ] **Step 3: Implement** the three components (CVA, `forwardRef`, Avra tokens only).
- [ ] **Step 4: Run, expect pass** (axe at `error`), then `cd packages/ui && pnpm tsc --noEmit`, `pnpm --filter @aazucena/ui lint`, and `pnpm --filter @aazucena/design-system exec vitest run src/__tests__/ui-token-usage.test.ts`.
- [ ] **Step 5: Add the changeset**, run `pnpm --filter @aazucena/ui build:registry`.
- [ ] **Step 6: Commit as three concerns:** `✨ feat(ui): add ReactionChip, ReactionBar and ChoicePrompt` (components, barrel, registry, changeset); `✨ feat(ui): give Tooltip an optional pointer and the panel look`; `📝 docs(storybook): add reaction and choice prompt stories with play tests`.

### Task 6: `EmojiPicker` and the big emoji bubble (`@aazucena/ui`)

**Files:**

- Modify: `packages/ui/package.json` (`frimousse` exact version, approved), `packages/ui/src/components/ui/chat/chat-message.tsx` (`chatBubbleVariants.variant.emoji`), `packages/ui/scripts/build-registry.ts` (list `frimousse` as a dependency)
- Create: `packages/ui/src/components/ui/emoji-picker.tsx`; export from the barrel
- Create: `apps/storybook/stories/components/emoji-picker.stories.tsx`, `apps/storybook/stories/fixtures/emojibase-en.json` (a small committed subset), add a `BigEmoji` story and a composed `AIMessageWithReactions` story to `apps/storybook/stories/components/chat.stories.tsx`
- Modify: the same changeset as Task 5 (or a new one if Task 5 shipped)

**Interfaces:**

- `EmojiPicker`: `{ variant?: "default" | "bubble"; skinTones?: boolean; emojibaseUrl?: string; onSelect: (emoji: string) => void; className? }`, wrapping Frimousse's `EmojiPicker.Root`, `Search`, `Viewport`, `Loading`, `Empty`, `List` (and `SkinToneSelector` when `skinTones`), styled with Avra tokens. `bubble` is the compact size for the chat panel (fits 320 px wide, height ≤ 280 px). Emojis the device can't draw are hidden by Frimousse's default `emojiVersion`.
- `ChatBubble variant="emoji"`: no background, border or padding; `text-5xl leading-tight`; keeps `role` alignment; `aria-label` left to the caller.

- [ ] **Step 1: Write the stories with play tests** (data from the fixture through `emojibaseUrl` and an MSW-free `fetch` stub in the story's `beforeEach`): default ready; `bubble` ready; loading (fetch never resolves); search with no results (type `zzzz`, the empty state shows); skin tones on and off. Play: the search input is focused on open; typing filters; arrow keys move in the grid; Enter calls `onSelect`; Escape inside a `ReactionBar` closes the popover (composed story). `BigEmoji`: a user bubble with `😂` at `variant="emoji"`, `Rin reacted` and one `ReactionChip` right-aligned under it. `AIMessageWithReactions`: assistant `ChatBubble`, `ReactionBar variant="bubble" align="end"` with the `bubble` picker open upward.
- [ ] **Step 2: Run, expect failure**, then **add** `frimousse` (`pnpm --filter @aazucena/ui add frimousse@<exact>`), **implement**.
- [ ] **Step 3: Run, expect pass** (axe at `error`), then `cd packages/ui && pnpm tsc --noEmit`, the ui-token test, and `grep -rn "cdn.jsdelivr" apps/storybook/stories` finds nothing (no network in stories).
- [ ] **Step 4: Rebuild the registry**, update the changeset.
- [ ] **Step 5: Owner look:** stop and show screenshots of the Storybook test renders against the Figma frames; change the look as the owner asks before committing.
- [ ] **Step 6: Commit as three concerns:** `➕ chore(ui): add frimousse for the emoji picker`; `✨ feat(ui): add EmojiPicker and the big emoji bubble`; `📝 docs(storybook): add emoji picker and reaction chat stories`.

### Task 7: Carry reactions through the portfolio's API routes

**Files:**

- Create: `apps/portfolio/src/lib/utils/chat/reaction-parts.ts`, `apps/portfolio/src/pages/api/reaction.ts`, `apps/portfolio/src/pages/api/reaction/confirm.ts`, `apps/portfolio/src/pages/api/reaction/top.ts`
- Modify: `apps/portfolio/src/pages/api/brain.ts`, `apps/portfolio/src/lib/utils/chat/keeper-parts.ts` (its `KeeperDataParts` type gains the new parts, or a sibling `ReactionDataParts` merged into the UI message type)
- Test: `apps/portfolio/src/lib/utils/chat/__tests__/reaction-parts.test.ts`, `apps/portfolio/src/pages/api/__tests__/reaction.test.ts`, add to `brain.test.ts`

**Interfaces:**

- `reaction-parts.ts`:
  - `STARTER_QUICK = ["🤔", "💡", "😂", "❤️"]`, `PINNED = ["👍", "👎"]`; `quickRow(top: Array<{ emoji: string }>): string[]` = pinned, then the first four non-thumbs from `top`, padded from the starter set without duplicates (always 6).
  - `cleanReactionContext(value: unknown): ReactionContext | undefined` (`{ trajectoryId, reactionToken, emojis (1–5), answerExcerpt (≤ 500, trimmed) }`), `cleanContext(value: unknown): "worded" | "emoji_only"` (default `worded`), `cleanReadingSettled(value: unknown): boolean`.
  - `toReactionPart(event: string, data: string)` → `{ type: "data-reaction-reading"; data: {...} }`, `{ type: "data-rin-reaction"; data: { emoji } }`, `{ type: "data-emotion"; data: { emotion } }` (emotion in `RIN_EMOTIONS` from `@aazucena/constants`), or `null`.
  - `trajectoryPart(final: { trajectory_id?: string; reaction_token?: string | null })` → `{ type: "data-trajectory"; data: { trajectoryId, reactionToken } }` or `null` when the token is missing.
- `brain.ts`: forwards `reaction`, `context` and `reading_settled` (snake_case keys) when clean; writes the three new parts as they arrive and `data-trajectory` at `final_response`.
- `POST /api/reaction` (`{ trajectoryId, reactionToken, visitorId, emoji, action }`), `POST /api/reaction/confirm` (`{ trajectoryId, reactionToken, visitorId, meaning, tone }`): Zod-validated, body ≤ 2 KB (413), forwarded to the engine with `X-API-Key`; the engine's status, its `{ error, detail }` body (Task 2b codes, e.g. `BAD_TOKEN`, `TOO_MANY_CHANGES`) and any `Retry-After` header pass through unchanged; engine unreachable → 503 `{ error: "STORE_UNAVAILABLE", detail: "reactions unavailable" }`.
- `GET /api/reaction/top`: fetches `${ANALYTICS_URL}/api/stats/reactions/top` (new `ANALYTICS_URL` read like `INTEL_ENGINE_URL`), returns `{ quick: string[] }` via `quickRow`, header `Cache-Control: public, s-maxage=3600`; unset URL or any failure → the starter row.

- [ ] **Step 1: Write the failing tests:** `quickRow` (empty → pinned + starter; top with 👍 first → thumbs not duplicated; always 6); the three cleaners reject oversized, multi-line and wrong-type values; `toReactionPart` maps each event and rejects a bad emotion; `brain.test.ts`: `writes the trajectory part at final_response`, `writes no trajectory part without a token`, `forwards a clean reaction context`, `drops a forged context shape`, `emits the reading part before the text`; `reaction.test.ts`: forwards add with the key header, 413 on a 3 KB body, passes the engine's 403/409/429 through, 503 when `fetch` rejects; top route falls back on failure and sets the cache header.
- [ ] **Step 2: Run, expect failure**, **implement**, **run, expect pass**, then `pnpm --filter portfolio test` and `type-check`.
- [ ] **Step 3: Mutation proof:** forward the context unchecked → `drops a forged context shape` fails; restore.
- [ ] **Step 4: Commit as two concerns:** `✨ feat(portfolio): proxy reaction changes, confirmations and the quick row`; `✨ feat(portfolio): carry reactions, readings and emotion through /api/brain`.

### Task 8: Reaction state in the chat (portfolio)

**Files:**

- Create: `apps/portfolio/src/components/assistant/reaction-state.ts`, `apps/portfolio/src/components/assistant/useReactions.ts`
- Modify: `apps/portfolio/src/components/assistant/useAssistantChat.ts`
- Test: `apps/portfolio/src/components/assistant/__tests__/reaction-state.test.ts`, `apps/portfolio/src/components/assistant/__tests__/useReactions.test.tsx` (`// @vitest-environment happy-dom`)

**Interfaces:**

- `reaction-state.ts` (pure):
  - `emojiOnly(text: string): string[] | null` — graphemes by `Intl.Segmenter`, ignoring whitespace; 1–3 graphemes, each matching `/\p{Extended_Pictographic}|\p{Regional_Indicator}{2}/u` → the list; otherwise `null`.
  - `emojiStreak(userTexts: string[]): boolean` — the last text is emoji-only and (it's the only one, or the one before it is also emoji-only).
  - `applyLocal(current: string[], emoji: string, action): string[] | "cap"` — the same rules as the engine's `apply_change`; this test reads Task 1's `services/intel-engine/tests/fixtures/reaction_cases.json`, so both languages pass the same table.
  - `excerpt(text: string): string` — first 500 characters.
- `useReactions()` — `localStorage` keys `rin-visitor-id` (`crypto.randomUUID()`) and `rin-reactions` (`Record<trajectoryId, { emojis: string[]; read: boolean; live: boolean }>`; `live` is false for entries restored from storage); returns `{ visitorId, get(trajectoryId), toggle(trajectoryId, token, emoji): Promise<void>, markRead(trajectoryId), confirm(trajectoryId, token, meaning, tone): Promise<void> }`. `toggle` updates optimistically, calls `/api/reaction`, and reverts on any non-2xx.
- `useAssistantChat` changes:
  - `sendMessage` builds the body: `reaction` for the previous Rin answer when it has a `data-trajectory` part, unread non-thumb emojis and `live: true`; `context = emojiStreak(userTexts) ? "emoji_only" : "worded"`; `readingSettled` = the previous answer carried a `data-reaction-reading` part and the visitor clicked a meaning or this message has words. Mark the reactions read only when the reply carries a `data-reaction-reading` part (amendment 10); the `reaction` sent is the unread reactions of the most recent Rin answer that has any, with that answer's excerpt.
  - A message that is `emojiOnly` also calls `toggle(..., "add")` for each emoji on the previous Rin answer (recorded as reactions, then answered).
  - `answerWithChoice(meaning)` = `confirm(...)` then `sendMessage` of the meaning text with `readingSettled: true`; "Something else" focuses the composer.
  - `currentEmotion` also reads `data-emotion` parts (after `tool-set_emotion`).
  - Returns `quick` (fetched once from `/api/reaction/top`, starter row until then).

- [ ] **Step 1: Write the failing tests:** `emojiOnly` (`"😂"` → `["😂"]`, `"👍🏽 🎉"` → two, `"👨‍👩‍👧"` → one, `"😂 lol"` → null, four emojis → null, `""` → null); `emojiStreak` (first message emoji-only → true; worded then emoji → false; emoji, emoji → true); the shared case table passes in both languages; `useReactions`: `reverts the chip when the engine refuses` (stubbed `fetch` 503 → emojis restored); restored entries have `live: false`; `useAssistantChat` (stubbed transport): `never sends reactions on reloaded answers`, `sends unread reactions once and marks them read`, `keeps reactions unread when the reply asks a purpose and sends them with the next message`, `sends emoji_only after two emoji messages`, `records a big emoji as a reaction on the previous answer`, `reads data-emotion for Rin's face`.
- [ ] **Step 2: Run, expect failure**, **implement**, **run, expect pass**, then `pnpm --filter portfolio test` and `type-check`.
- [ ] **Step 3: Mutation proof:** drop the `live` check → `never sends reactions on reloaded answers` fails; restore.
- [ ] **Step 4: Commit:** `✨ feat(portfolio): track visitor reactions and send them with the next message`.

### Task 9: Reactions in Rin's chat (portfolio UI)

**Files:**

- Modify: `apps/portfolio/src/components/assistant/AssistantMessageList.tsx`, `AssistantChat.tsx`
- Create: `apps/portfolio/src/components/assistant/AssistantReactions.tsx`
- Test: `apps/portfolio/src/components/assistant/__tests__/AssistantReactions.test.tsx`

**Interfaces:**

- Consumes: `ReactionBar`, `ReactionChip`, `ChoicePrompt`, `EmojiPicker`, `ChatBubble variant="emoji"` (Tasks 5–6); `useReactions`, `answerWithChoice`, `quick` (Task 8); the data parts (Task 7).
- Under each Rin answer that has `data-trajectory`: `ReactionBar variant="bubble" align="end"` (the picker is `EmojiPicker variant="bubble"`), interactive only on the latest answer, read-only on older ones, hidden when the answer has no token.
- A `data-reaction-reading` part renders a `ChoicePrompt` inside the bubble between the reading line and the rest of the answer (amendment 15; the text is split where it starts with the part's `reading` string): `mode: "reading"` → the meanings as choices; `mode: "no_reading"` → the meanings plus `Something else`; chosen state after a click; only on the latest answer.
- A visitor message that is `emojiOnly` renders as `ChatBubble variant="emoji"` with `aria-label` "Sent <emojis>".
- A `data-rin-reaction` part on Rin's answer renders `Rin reacted` and a single unselected `ReactionChip size="sm"` (not a button), right-aligned under the visitor message it answers.
- The reading line is Rin's own text; the UI adds no extra copy except `Something else`, `Rin reacted`, and the two chip tooltips (amendment 15).

- [ ] **Step 1: Write the failing tests** (`@testing-library/react`): the bar shows the quick row and toggles call `toggle`; older answers show chips with no buttons; no bar without a token; a reading renders its meanings and a click calls `answerWithChoice`; `no_reading` adds `Something else`; an emoji-only visitor message renders without a bubble fill (class check for `variant="emoji"`); Rin's reaction chip sits under the visitor message.
- [ ] **Step 2: Run, expect failure**, **implement**, **run, expect pass**, then `pnpm --filter portfolio test`, `type-check`, and `pnpm --filter @aazucena/design-system exec vitest run src/__tests__/portfolio-token-usage.test.ts`.
- [ ] **Step 3: Owner look:** screenshots of the test renders for collapsed and expanded, compared with the Figma Sheet 5 frames; change as asked before committing.
- [ ] **Step 4: Commit:** `✨ feat(portfolio): show reactions, readings and big emojis in Rin's chat`.

### Task 10: Live rules, docs and the owner runbook

**Files:**

- Modify: `apps/portfolio/src/lib/utils/chat/live-rules.ts` (+ its test), `apps/portfolio/src/__live__/prompts.ts`, `apps/portfolio/src/__live__/rin.live.ts`
- Modify: `docs/features/rin.md`, `docs/next-release-backlog.md`, `docs/phase-5-testing.md`, `README.md`, `docs/CONTEXT.md`, `services/intel-engine/README.md`, `services/clickhouse/README.md`

**Interfaces:**

- `opensWithReading(answer: string, emojis: string[]): { ok; reason? }` — the first sentence contains every emoji (the code writes it, so this mostly guards the intent step's wording); `emojiCount(answer: string, max = 2)` — at most `max` emoji graphemes; `isStreakLine(answer: string, emojis: string[])` — equals the fixed line.
- Two live prompts on the brain path: one worded message with a reaction attached (`opensWithReading`, `emojiCount`), one emoji-only message (`isStreakLine`).
- Runbook (backlog, owner, batched with the other runbooks): set `REACTION_SECRET` on intel-engine (Railway); set `ANALYTICS_URL` on the portfolio (Vercel); apply V011 with `migrate.sh status` then `apply`; after deploy, react once and check a row in `visitor_reactions_log` and a `V` score on the Trajectories page. Vercel WAF per-IP rules on the portfolio project (amendment 17), staged with `vercel firewall rules add ... --action rate_limit --rate-limit-keys ip`, each first with `--rate-limit-action log` at a generous limit, reviewed in the Firewall traffic view, then published by the owner and tightened to `rate_limit` (429): `/api/reaction` prefix, log at 300 per 60 s then enforce 60 per 60 s; `/api/brain` and `/api/chat`, log at 100 per 60 s then enforce 20 per 60 s. Counters are per region.
- Docs: `rin.md` gets a "Reactions" section (the five behaviours, the streak rule, the keeper rule, the score); `CONTEXT.md` gets one architecture paragraph (where each rule lives, the token, the log table) and the test counts; `phase-5-testing.md` names the new tests.

- [ ] **Step 1: Write the failing rule tests** (pass and fail for each rule), **implement**, **run, expect pass**.
- [ ] **Step 2: Add the live prompts**; prove `AI_GATEWAY_API_KEY= pnpm --filter portfolio ai:live` still refuses (do not run it with a key).
- [ ] **Step 3: Update the docs** with counts from Tasks 1–9's final runs; `npx prettier --check` the changed files.
- [ ] **Step 4: Commit as two concerns:** `✅ test(portfolio): add live rules for reaction readings`; `📝 docs(rin): document visitor reactions and the owner runbook`.

## Verification (whole plan)

- `cd services/intel-engine && .venv-tests/bin/pytest -q` with and without `TEST_DATABASE_URL`; `pnpm --filter analytics test` and `exec tsc --noEmit`; `pnpm --filter portfolio test` and `type-check`; `cd packages/ui && pnpm tsc --noEmit`; the Storybook story files for Tasks 5–6 through `vitest`; the three token-usage guards.
- Each task's mutation proof fails the named test and passes once restored.
- No test reaches the network (stubs listed in each task report; no `cdn.jsdelivr` in stories).
- End to end, offline: a fake-model brain run with a reaction attached emits `reaction_reading` before the first token, the portfolio test renders the choice buttons, and a confirm reaches the faked engine store with the right trajectory.
- Owner, after merge: the runbook in Task 10, then one `ai:live` run.
