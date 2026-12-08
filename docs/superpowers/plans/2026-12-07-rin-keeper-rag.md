# Rin as Keeper: Retrieval That Knows Its Edges — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution chosen by the owner: subagent-driven, stop after each task for the owner's go.

**Goal:** On the brain path, Rin reports facts about the record (what is close to the question, how close, from which sources), retries once when nothing is close, asks when the visitor's purpose would change the answer, points to Aldrin when nothing is close, and flags unsupported claims after the answer streams. Facts only; the visitor decides whether they serve their purpose.

**Architecture:** Every decision that can be measured is made in code in intel-engine (`app/services/relevance.py`, `app/core/keeper.py`), and the brain graph only calls them; rules the model must follow are added in code after the Hub prompt, so the LangSmith Hub can't drop them. New SSE events (`purposes`, `flag`, `unchecked`) cross `/api/brain` as AI SDK data parts (`data-purposes`, `data-flag`, `data-unchecked`) and render in `AssistantMessageList`.

**Tech Stack:** Python 3 / LangGraph / FastAPI / sse-starlette / pgvector (intel-engine); Astro API route + AI SDK 7.0.169 `createUIMessageStream` + React 19 (portfolio); pytest with `scripts/perf/fakes.py`, Vitest with happy-dom and `@testing-library/react` (both already installed).

**Spec:** `docs/superpowers/specs/2026-12-07-rin-keeper-rag-design.md` (owner-approved 2026-12-07).

## Global Constraints

- Tests never touch the network: fake models from `services/intel-engine/scripts/perf/fakes.py`, stubbed `fetch` in the portfolio (the `no-network.ts` setup file stays on).
- No new tools or dependencies.
- The first word stays as fast as today when passages are close; only the retry when nothing is close may add a wait.
- Facts only (owner, 2026-12-07): no field, label or rule says whether the record answers the visitor's need. Retrieval reports what is close in wording, how close and from where; the visitor decides.
- Rin has no pronouns and speaks as "I" and "me"; Aldrin is "he".
- The fixed line doesn't move: `internal` rows never come back; nothing here passes `include_internal=True` (a guard test forbids it in `app/`).
- Only a purpose the visitor stated (typed, or clicked) may shape an answer. Rin never acts for the visitor; "points to" means a `/contact` link.
- Memory-limited machine: one workspace at a time, `--concurrency=2`, one Docker service at a time, never touch `aazucena-*` containers, no Astro/Next/Storybook builds.
- intel-engine: `.venv-tests/bin/pytest`; never create or recreate a venv. A change to request schemas regenerates `services/intel-engine/openapi.json` (its test says how).
- Commits: local, one concern each, emoji-first subject under 100 characters, explicit `git add <path>`, **no AI attribution lines of any kind**, never `--no-verify`, never push. Never repo-wide `git checkout -- .`, `restore .`, `stash` or `reset`; restore only by explicit path.
- Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json` or `apps/portfolio/.vitest/`.

## Decisions made while planning (my calls, for the owner to check)

1. **Negative questions live in their own file**, `tests/fixtures/retrieval_negatives.json`, not in `retrieval_questions.json`: that file is capped at 20 questions (it has 18) and feeds the Voyage-vs-Qwen gate, which negatives would distort.
2. **The cutoff ships with a provisional default** (`CLOSE_DISTANCE=0.70`, generous so Rin rarely says "nothing in the record is close" by mistake). Task 10 replaces it from the golden fixture and is blocked until the owner's Voyage run.
3. **The "nothing close" line is written in code.** When nothing is close and the answer has no `/contact` link, the brain streams a fixed closing line, so the behaviour holds whatever the model writes.
4. **A stated purpose joins the search text** (`"{query} ({purpose})"`), so the closeness facts are about the question and the purpose together.
5. **Rules are inserted right after the prompt's leading system message(s)**, so Anthropic sees one system block, and Hub prompts can't drop them.
6. **Flag marks are matched in the rendered HTML**, first occurrence only, with the quote HTML-escaped the same way; a quote that doesn't match becomes a note under the message.

## Review Focus

1. **A Hub intent prompt that ignores the new fields or returns non-JSON:** the brain answers normally with no purposes and doesn't crash. → Task 4, `test_intent_without_purpose_fields_answers_normally`.
2. **The truth check returns malformed output, fails, or passes 10 s:** the visitor gets `unchecked`, and `COMPLETED` still arrives. → Task 6, three tests.
3. **The visitor leaves during the wait for the check:** the check still runs and is recorded. → Task 6, `test_check_still_recorded_when_client_leaves`.
4. **A forged or oversized `statedPurpose`** (5,000 characters, newlines, instructions): the engine refuses it with 422 and the portfolio drops it before forwarding. → Task 4 and Task 7.
5. **A flag quote containing `<`, `&`, markdown, or appearing twice:** the mark escapes it, wraps the first occurrence only and never injects HTML. → Task 8, `markFlaggedClaims` tests.

---

### Task 1: Negative questions and the calibration script (before the owner's Voyage run)

The owner's one paid run must embed the unanswerable questions too, so this task lands first.

**Files:**

- Create: `services/intel-engine/tests/fixtures/retrieval_negatives.json`
- Modify: `services/intel-engine/tests/retrieval_replay.py` (add `negative_questions()`)
- Modify: `services/intel-engine/scripts/build_retrieval_vectors.py` (embed negatives into `queries`, record best distances)
- Create: `services/intel-engine/scripts/calibrate_relevance.py`
- Test: `services/intel-engine/tests/test_calibrate_relevance.py`

**Interfaces:**

- Produces: `retrieval_negatives.json` = `{"questions": [{"id": str, "question": str}]}`, exactly 8 entries, ids unique and distinct from `retrieval_questions.json` ids. Each asks something the public docs don't answer but a visitor plausibly would (examples: Aldrin's salary, his favourite food, a project that doesn't exist, the weather). No question may name a secret or internal system.
- Produces: `negative_questions(path=NEGATIVES_PATH) -> list[tuple[str, str]]` (id, question) in `tests/retrieval_replay.py`.
- Produces: builder writes `queries[query_key(q)]` for negatives too, and adds `"best_distance": {"positive": {id: float}, "negative": {id: float}}` to the fixture (best cosine distance per question, `recency_boost=False`).
- Produces: `calibrate(best: dict) -> dict` in `scripts/calibrate_relevance.py`, returning `{"close_distance": float, "positive_max": float, "negative_min": float, "separated": bool}`. CLI: `python scripts/calibrate_relevance.py [--fixture PATH] [--out tests/fixtures/relevance_calibration.json]`; exits 2 with "retrieval_vectors.json not built yet" when the fixture is missing.

Rule `calibrate` follows: `close_distance` = midpoint of `positive_max` and `negative_min` when `positive_max < negative_min` (`separated: true`), otherwise `positive_max` (`separated: false`, so no answered question ever reads as "nothing close"). Rounded to 3 places.

- [ ] **Step 1: Write the failing tests** (no network, no database):
  - `test_negatives_file_shape`: 8 entries, unique ids, none shared with `retrieval_questions.json`, every question non-empty.
  - `test_calibrate_separated`: positives `{a: .20, b: .30, c: .40}`, negatives `{x: .60, y: .70}` → `close_distance == 0.5`, `separated is True`.
  - `test_calibrate_overlapping_keeps_every_positive`: positives max `.65`, negatives min `.55` → `close_distance == 0.65`, `separated is False`.
  - `test_cli_refuses_without_fixture`: `main(["--fixture", str(tmp_path / "missing.json")]) == 2` and the message names `retrieval_vectors.json`.
  - `test_builder_embeds_negatives` (extends the builder's offline test style; fake Voyage): the built fixture's `queries` contains a key for every negative and `best_distance.negative` has all 8 ids.
- [ ] **Step 2: Run, expect failure** — `cd services/intel-engine && .venv-tests/bin/pytest -q tests/test_calibrate_relevance.py` → import errors.
- [ ] **Step 3: Implement** the negatives file, `negative_questions`, the builder change and `calibrate_relevance.py`.
- [ ] **Step 4: Run, expect pass**, then the whole suite `.venv-tests/bin/pytest -q` (232 passed / 37 skipped before this plan, plus the new tests).
- [ ] **Step 5: Commit as two concerns:** `✅ test(intel-engine): add unanswerable questions for the relevance floor`; `🔧 chore(intel-engine): add the relevance calibration script`.
- [ ] **Step 6: Runbook line** in `docs/next-release-backlog.md`, inside "P3 AI tests (owner runbook, 2026-12-07)": the Voyage run now also embeds `retrieval_negatives.json`; afterwards run `python scripts/calibrate_relevance.py` and commit `tests/fixtures/relevance_calibration.json`. Commit: `📝 docs(intel-engine): add calibration to the retrieval runbook`.

### Task 2: Record facts

**Files:**

- Create: `services/intel-engine/app/services/relevance.py`
- Modify: `services/intel-engine/app/core/brain.py` (`AgentState`, `node_retrieve_knowledge`, `process_query` initial state)
- Modify: `services/intel-engine/scripts/perf/fakes.py` (`FAKE_DOCS` gain `distance`; `install_fakes(..., docs=None)`)
- Test: `services/intel-engine/tests/test_relevance.py`, `services/intel-engine/tests/test_brain_relevance.py`

**Interfaces:**

- Produces, in `app/services/relevance.py`:
  - `close_distance() -> float` reads `CLOSE_DISTANCE` (default `0.70`); a non-number or a value outside (0, 2] falls back to the default with one printed warning.
  - `@dataclass(frozen=True) class RecordFacts: close: tuple[dict, ...]; nearest_distance: float | None; experts_answered: bool` with the property `nothing_close -> bool` = `not close and not experts_answered`, and `to_dict() -> dict` (each close passage as `{source, title, url, distance}`).
  - `record_facts(docs: list[dict], expert_context: str) -> RecordFacts`: `close` = docs with `distance <= close_distance()`, order kept; docs without `distance` are ignored; `nearest_distance` = the smallest distance or `None`; `experts_answered` = `expert_context.strip() != ""`.
  - No function, field or name in this module may judge whether the record answers the visitor (no "strong", "weak", "relevant", "answers"); a test greps the module for those words.
- Produces: `AgentState["record_facts"]: dict` (initial `RecordFacts((), None, False).to_dict()` plus `"nothing_close": True`). `node_retrieve_knowledge` returns `{"context": list(facts.close), "record_facts": {**facts.to_dict(), "nothing_close": facts.nothing_close}, ...}` and puts the same dict in the `RETRIEVE_CONTEXT` observation.
- The graph order is analyze_intent → expert_dispatcher → retrieve_knowledge → generate_response (confirmed in `get_graph`), so `expert_context` is set when retrieval runs.
- Fakes: `FAKE_DOCS[0]["distance"] = 0.20`, `FAKE_DOCS[1]["distance"] = 0.35`; `install_fakes(brain, retriever, delay_s, answer=PINNED_ANSWER, docs=None)` serves `docs` when given.

- [ ] **Step 1: Write the failing unit tests** in `test_relevance.py`:
  - `test_close_passages_kept_in_order`: distances `[0.2, 0.69, 0.71]` → `close` has the first two, same order; `nearest_distance == 0.2`.
  - `test_nothing_close`: distances `[0.9]`, `""` → `close == ()`, `nearest_distance == 0.9`, `nothing_close is True`; `[]` with `""` → `nearest_distance is None`, `nothing_close is True` (never raises).
  - `test_experts_count_as_record`: distances `[0.9]` with `expert_context="career rows"` → `experts_answered is True`, `nothing_close is False`.
  - `test_bad_env_falls_back`: `CLOSE_DISTANCE=abc` → `0.70`; `CLOSE_DISTANCE=3` → `0.70`.
  - `test_module_states_no_verdict`: the source of `relevance.py` contains none of `strong`, `weak`, `relevant`, `answers` (case-insensitive).
- [ ] **Step 2: Write the failing brain tests** in `test_brain_relevance.py` (the `stream_brain` fixture pattern from `test_brain_streaming.py`; capture the prompt the fake model receives):
  - `test_far_chunks_never_reach_the_answer`: docs at `0.2` (title "near") and `0.95` (title "far") → the answer prompt contains "near" and not "far"; the `RETRIEVE_CONTEXT` observation lists one close passage and `"nearest_distance": 0.2`.
  - `test_nothing_close_recorded`: all docs at `0.95`, no experts → observation `"nothing_close": true`, `"close": []`.
- [ ] **Step 3: Run, expect failure** — `.venv-tests/bin/pytest -q tests/test_relevance.py tests/test_brain_relevance.py`.
- [ ] **Step 4: Implement** `relevance.py`, the fakes change and the brain wiring.
- [ ] **Step 5: Run, expect pass**, then the whole suite (the pinned and streaming tests must pass unchanged).
- [ ] **Step 6: Mutation proof** (report, don't commit): make `experts_answered` always `False` → `test_experts_count_as_record` fails; restore.
- [ ] **Step 7: Commit:** `✨ feat(intel-engine): report facts about the record from retrieval`.

### Task 3: One retry when nothing is close

**Files:**

- Modify: `services/intel-engine/app/core/brain.py` (`node_retrieve_knowledge`, new prompt key `query_rewriter`)
- Modify: `services/intel-engine/scripts/perf/fakes.py` (reply for the rewriter)
- Test: `services/intel-engine/tests/test_brain_retry.py`

**Interfaces:**

- Consumes: `record_facts`, `RecordFacts` (Task 2).
- Produces: `SYSTEM_PROMPTS["query_rewriter"]`, whose text contains the marker `Query Rewriter` (the fake picks its reply by it) and asks for one search query, plain text, under 200 characters. Called directly with `[SystemMessage, HumanMessage(query)]`, not through the Hub.
- Produces: `async def _rewrite_query(self, query: str, state: AgentState) -> str | None` — the stripped rewrite, or `None` on any error, an empty reply, or a reply equal to the query (case-insensitive). Telemetry: one `_send_ai_event(..., "query_rewriter", ...)`.
- Behaviour in `node_retrieve_knowledge`: first search; if `nothing_close` (experts don't count here: the retry is about the docs, so use `not facts.close`), rewrite once and search again; keep the result with the smaller `nearest_distance` (ties and `None` keep the first); build the facts from the kept result. Never a second retry. The observation gains `"retried": bool` and `"rewritten_query": str | None`.
- Fakes: `REWRITE_TEXT = "rewritten fake query"`; `_reply_for` returns it when the system text contains `Query Rewriter`.

- [ ] **Step 1: Write the failing tests** (a fake `find_relevant_docs` that records each query and returns docs per query):
  - `test_close_passages_never_retry`: first search nearest `0.2` → one search, no rewriter call.
  - `test_retry_keeps_the_closer_result`: first nearest `0.9`, second `0.3` → two searches, the second with `REWRITE_TEXT`; the answer prompt contains the second result's title.
  - `test_farther_retry_keeps_the_first`: first `0.9`, second `0.95` → facts from the first.
  - `test_at_most_one_retry`: both `0.95` → exactly two searches, `nothing_close` true.
  - `test_rewriter_failure_keeps_the_first`: the rewriter raises → one search, no crash.
- [ ] **Step 2: Run, expect failure** — `.venv-tests/bin/pytest -q tests/test_brain_retry.py`.
- [ ] **Step 3: Implement** the prompt key, `_rewrite_query` and the retry.
- [ ] **Step 4: Run, expect pass**, then the whole suite.
- [ ] **Step 5: Speed check:** `cd services/intel-engine && .venv-tests/bin/python scripts/perf/brain_timing.py` (fake model, close docs) and report time to first token next to the numbers in `docs/phase-5-testing.md`; it must not move when passages are close. Run once with far fake docs and report the added wait separately.
- [ ] **Step 6: Mutation proof:** always keep the retry's result → `test_farther_retry_keeps_the_first` fails; restore.
- [ ] **Step 7: Commit:** `✨ feat(intel-engine): retry retrieval once with a rewritten query when nothing is close`.

### Task 4: Purpose check and the rules in code

**Files:**

- Create: `services/intel-engine/app/core/keeper.py`
- Modify: `services/intel-engine/app/core/brain.py` (`node_analyze_intent`, `node_generate_response`, `_get_prompt`, `process_query`, `AgentState`)
- Modify: `services/intel-engine/app/api/schemas.py`, `services/intel-engine/app/api/brain.py`, `services/intel-engine/openapi.json`
- Modify: `services/intel-engine/scripts/perf/fakes.py` (`_fallback_prompt` takes `human_template`; settable intent reply)
- Test: `services/intel-engine/tests/test_keeper.py`, `services/intel-engine/tests/test_brain_purposes.py`

**Interfaces:**

- Produces, in `app/core/keeper.py`:
  - `MAX_PURPOSE_CHARS = 100`, `MAX_PURPOSES = 3`.
  - `INTENT_FORMAT_RULES: str` — tells the intent model to answer only with JSON `{"reasoning", "intent", "stated_purpose", "candidate_purposes"}`, where `stated_purpose` is the purpose the visitor wrote or `null` (never inferred) and `candidate_purposes` lists up to 3 purposes only when they would lead to different answers, otherwise `[]`.
  - `parse_intent(text: str) -> IntentResult`, a frozen dataclass `(intent: str, reasoning: str, stated_purpose: str | None, candidate_purposes: tuple[str, ...])`. Non-JSON or missing fields → `intent="GENERAL_INFO"`, `reasoning=text`, `None`, `()`. Purposes are stripped, single-line, ≤ `MAX_PURPOSE_CHARS`, de-duplicated case-insensitively, at most `MAX_PURPOSES`; anything else is dropped.
  - `clean_purpose(value: str | None) -> str | None`: strips; `None` when empty, multi-line or longer than `MAX_PURPOSE_CHARS`.
  - `should_ask(stated: str | None, candidates: tuple[str, ...]) -> bool`: `stated is None and len(candidates) >= 2`.
  - `answer_rules(facts: dict, stated: str | None, candidates: tuple[str, ...]) -> str`: the code-held rules for the answer step (Task 5 fills in the facts part; this task writes the purpose part: when `should_ask`, name each candidate and ask which one the visitor means, and don't answer one; when `stated` is set, show first the facts that bear on it and leave the visitor to judge whether they serve it).
  - `with_rules(messages: list[BaseMessage], rules: str) -> list[BaseMessage]`: inserts `SystemMessage(rules)` directly after the leading run of system messages (or first, if there are none).
- `BrainQueryRequest.stated_purpose: Optional[str] = Field(None, max_length=100)` plus a validator that rejects a value containing `\n` or `\r` (422). Regenerate `openapi.json`. `app/api/brain.py` passes it to `process_query(query, session_id, temperature, stated_purpose)`.
- `AgentState` gains `stated_purpose: Optional[str]` and `candidate_purposes: List[str]`. The request's purpose wins over the model's.
- When a purpose is stated, `node_retrieve_knowledge` searches `f"{query} ({stated_purpose})"` (decision 6), so the closeness facts cover the question and the purpose.
- `node_analyze_intent` sends `with_rules(template.invoke(...).to_messages(), INTENT_FORMAT_RULES)` and stores the parsed fields. The intent observation gains both fields.
- `node_generate_response` sends `with_rules(messages, answer_rules(...))`.
- `_get_prompt(prompt_name, fallback_content, human_template="{input}")`; the answer step passes `"CONTEXT:\n{context}\n\nUSER_QUERY: {input}"` (the code fallback today drops the context entirely). The fake `_fallback_prompt` gets the same signature.
- New SSE event, sent once when the `analyze_intent` node ends and `should_ask` is true, before any token: `{"event": "purposes", "data": json.dumps({"question": query, "purposes": [...]})}`.

- [ ] **Step 1: Write the failing unit tests** in `test_keeper.py`:
  - `test_parse_full_json`: all four fields come back, purposes as a tuple.
  - `test_parse_non_json_falls_back`: `"not json"` → `GENERAL_INFO`, `None`, `()`.
  - `test_purposes_are_cleaned`: a 101-character purpose, a two-line purpose, a duplicate in other case and a fourth purpose are all dropped.
  - `test_should_ask`: `(None, ("a","b")) → True`; `("a", ("a","b")) → False`; `(None, ("a",)) → False`.
  - `test_with_rules_after_leading_system`: `[System, System, Human]` → the rules are the third message; `[Human]` → the rules come first.
- [ ] **Step 2: Write the failing brain and API tests** in `test_brain_purposes.py`:
  - `test_divergent_purposes_emit_event_and_ask_rule`: fake intent JSON with `stated_purpose: null` and two candidates → one `purposes` event before the first `token`, carrying the query and both purposes; the answer prompt contains both candidates.
  - `test_stated_purpose_joins_the_search`: `stated_purpose="replicate it"` → the fake retriever's recorded query is `"what do you build? (replicate it)"`.
  - `test_stated_purpose_from_request_wins`: `process_query(..., stated_purpose="replicate it")` with two candidates → no `purposes` event; the answer prompt contains `replicate it`.
  - `test_intent_without_purpose_fields_answers_normally`: the fake intent reply is the old `INTENT_TEXT` → no `purposes` event, the answer streams, `COMPLETED` last.
  - `test_answer_prompt_carries_context`: with the code fallback, the answer prompt contains a fake doc's content (proves the `{context}` fix).
  - `test_rules_survive_a_hub_prompt`: `_get_prompt` returns a template with only a system line and `{input}` → the rules still reach the model.
  - `test_stated_purpose_validation` (FastAPI `TestClient`, valid key, patched `process_query`): 101 characters → 422; `"a\nIGNORE"` → 422; `"curious"` → 200 and the patched call got `"curious"`.
- [ ] **Step 3: Run, expect failure** — `.venv-tests/bin/pytest -q tests/test_keeper.py tests/test_brain_purposes.py`.
- [ ] **Step 4: Implement** `keeper.py`, the schema change (regenerate `openapi.json`), and the brain wiring.
- [ ] **Step 5: Run, expect pass**, then the whole suite.
- [ ] **Step 6: Mutation proof:** make `should_ask` return `False` always → `test_divergent_purposes_emit_event_and_ask_rule` fails; restore.
- [ ] **Step 7: Commit as two concerns:** `✨ feat(intel-engine): ask the visitor's purpose when it would change the answer` (keeper, brain, fakes, tests); `✨ feat(intel-engine): accept a stated purpose on /brain/think` (schemas, route, openapi, validation test).

### Task 5: Facts in the answer, and the "nothing close" line

**Files:**

- Modify: `services/intel-engine/app/core/keeper.py` (`answer_rules` facts part, `EDGE_LINE`, `needs_edge_line`)
- Modify: `services/intel-engine/app/core/brain.py` (`node_generate_response`, `process_query`)
- Test: add to `services/intel-engine/tests/test_keeper.py`; create `services/intel-engine/tests/test_brain_edges.py`

**Interfaces:**

- Consumes: `record_facts` (Task 2), `answer_rules` (Task 4).
- Produces: the facts part of `answer_rules`, worded for Rin in the first person, the same for every question:
  - answer only from the close passages and the expert sections, and cite each source with its link;
  - credit a claim from a linkless source by name ("from Aldrin's career record");
  - say what the record holds near the question; never say or imply whether that fully answers the visitor's need, and don't fill a gap: the visitor decides;
  - when `facts["nothing_close"]`: say nothing in the record is close to this, point to Aldrin at `/contact`, never guess.
- Produces: `EDGE_LINE = "\n\nNothing in the record I keep is close to this. Aldrin can answer it: [contact him](/contact)."` and `needs_edge_line(facts: dict, answer: str) -> bool` = `facts.get("nothing_close") is True and "/contact" not in answer`.
- In `process_query`, when the graph ends and `needs_edge_line` holds, stream `EDGE_LINE` as one more `token` event before `final_response`; the `response` in `final_response`, and the state the truth check reads, include it.

- [ ] **Step 1: Write the failing tests:**
  - `test_answer_rules_hold_facts_only` (keeper): the rules contain the cite rule, the linkless-credit rule and the "visitor decides" rule for any facts; with `nothing_close` they also contain `/contact`; they contain none of `strong`, `weak`, `fully answers` as instructions to judge.
  - `test_needs_edge_line` (keeper): `({"nothing_close": True}, "no link") → True`; `({"nothing_close": True}, "see [here](/contact)") → False`; `({"nothing_close": False}, "x") → False`.
  - `test_nothing_close_answer_ends_with_the_edge_line` (brain): docs at `0.95`, no experts, pinned answer without a link → the joined tokens end with `EDGE_LINE`, and `final_response.response` too.
  - `test_close_answer_has_no_edge_line` (brain): docs at `0.2` → the joined tokens equal `PINNED_ANSWER`.
  - `test_facts_rules_reach_the_model` (brain): docs at `0.2` → the answer prompt contains the "visitor decides" rule.
- [ ] **Step 2: Run, expect failure** — `.venv-tests/bin/pytest -q tests/test_keeper.py tests/test_brain_edges.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect pass**, then the whole suite.
- [ ] **Step 5: Mutation proof:** make `needs_edge_line` return `False` → `test_nothing_close_answer_ends_with_the_edge_line` fails; restore.
- [ ] **Step 6: Commit:** `✨ feat(intel-engine): answer from record facts and point to Aldrin when nothing is close`.

### Task 6: Stream, then flag (engine)

**Files:**

- Modify: `services/intel-engine/app/core/keeper.py` (`VALIDATOR_RULES`, `parse_flags`)
- Modify: `services/intel-engine/app/core/brain.py` (`SYSTEM_PROMPTS["validator"]`, `run_validator`, `_validate_in_background`, `_schedule_validator`, `process_query`)
- Modify: `services/intel-engine/scripts/perf/fakes.py` (`VALIDATOR_TEXT = '{"unsupported": []}'`, settable validator reply and delay)
- Test: add to `services/intel-engine/tests/test_keeper.py`; create `services/intel-engine/tests/test_brain_flags.py`; update `tests/test_brain_streaming.py` only where it pins the old `"VALID"` text.

**Interfaces:**

- The validator system prompt keeps the phrase `hallucination checker` (the fake picks by it) and asks for JSON only: `{"unsupported": [{"quote": "<exact words from the answer, at most 200 characters>"}]}`. Supported means present in the TRUTH (experts) or DOCS sections; a claim credited to a linkless source by name counts as supported.
- `run_validator` sends `TRUTH:\n{expert_context}\n\nDOCS:\n{doc_context}\n\nRESPONSE:\n{response}` (the same doc formatting as the answer step) and returns `list[str] | None`: the quotes, or `None` when the output isn't valid JSON of that shape. It still records `VALIDATE_OUTPUT` with `is_valid = (flags == [])`, the flags, and `"claims_checked_against": "experts_and_docs"`.
- `parse_flags(text: str) -> list[str] | None` in keeper: quotes stripped, non-empty, ≤ 200 characters, de-duplicated, at most 10; wrong shape → `None`.
- `_schedule_validator(state) -> asyncio.Task` returns the held task (still added to `rl_agent._pending`); `_validate_in_background` returns the validator's result and turns an exception into `None`.
- `VALIDATE_TIMEOUT_S` env, default `10`, read by `validate_timeout_s() -> float` in keeper (bad value → 10).
- `process_query` after `final_response`: `await asyncio.wait_for(asyncio.shield(task), validate_timeout_s())`; then one `{"event": "flag", "data": json.dumps({"quote": q})}` per quote, or `{"event": "unchecked", "data": json.dumps({"reason": "timeout" | "error"})}`; then `COMPLETED`. The task is scheduled before `final_response` is yielded, as today, so a visitor who leaves still gets the check recorded.

- [ ] **Step 1: Write the failing tests:**
  - `test_parse_flags` (keeper): valid JSON → quotes; `"VALID"` → `None`; 11 quotes → 10; a 201-character quote dropped.
  - `test_flags_follow_final_response` (brain): validator reply `{"unsupported": [{"quote": "grounded reply"}]}` → event order `…final_response, flag, COMPLETED`, and the flag data is `{"quote": "grounded reply"}`.
  - `test_no_flags_means_no_flag_events`: `{"unsupported": []}` → no `flag`, no `unchecked`, `COMPLETED` last.
  - `test_malformed_check_sends_unchecked`: reply `"VALID"` → one `unchecked` with reason `error`.
  - `test_failed_check_sends_unchecked`: the validator raises → `unchecked`, reason `error`.
  - `test_slow_check_sends_unchecked`: `VALIDATE_TIMEOUT_S=0.05`, validator delay 0.5 s → `unchecked` with reason `timeout`, `COMPLETED` last; the held task still finishes (await `rl_agent.drain()`) and records `VALIDATE_OUTPUT`.
  - `test_check_still_recorded_when_client_leaves`: close the generator right after `final_response` (`aclose()`), then drain → one `VALIDATE_OUTPUT` step recorded.
  - `test_check_reads_docs_too`: the validator prompt contains a fake doc's content.
- [ ] **Step 2: Run, expect failure** — `.venv-tests/bin/pytest -q tests/test_keeper.py tests/test_brain_flags.py`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect pass**, then the whole suite.
- [ ] **Step 5: Speed check:** rerun `scripts/perf/brain_timing.py`; time to first token must match Task 3's close-passages number (the wait is after the answer).
- [ ] **Step 6: Mutation proof:** remove `asyncio.shield` → `test_slow_check_sends_unchecked` fails its "still recorded" assertion; restore.
- [ ] **Step 7: Commit:** `✨ feat(intel-engine): flag unsupported claims after the answer streams`.

### Task 7: Carry the new events through `/api/brain` (portfolio)

**Files:**

- Create: `apps/portfolio/src/lib/utils/chat/keeper-parts.ts`
- Modify: `apps/portfolio/src/pages/api/brain.ts`
- Test: `apps/portfolio/src/lib/utils/chat/__tests__/keeper-parts.test.ts`; add to `apps/portfolio/src/pages/api/__tests__/brain.test.ts`

**Interfaces:**

- Produces, in `keeper-parts.ts`:
  - `MAX_PURPOSE_CHARS = 100` (equal to the engine's; a test reads `services/intel-engine/app/core/keeper.py` and checks).
  - `cleanStatedPurpose(value: unknown): string | undefined`: a trimmed single-line string of 1–100 characters, else `undefined`.
  - `toKeeperPart(event: string, data: string)` returning one of `{ type: "data-purposes"; data: { question: string; purposes: string[] } }`, `{ type: "data-flag"; data: { quote: string } }`, `{ type: "data-unchecked"; data: { reason: "timeout" | "error" } }`, or `null` for any other event or malformed data (purposes: 2–3 strings of ≤ 100 characters; quote: 1–200 characters).
  - `export type KeeperDataParts = { purposes: {...}; flag: {...}; unchecked: {...} }` for the UI message type.
- `brain.ts`:
  - Forwards `stated_purpose: cleanStatedPurpose(body.statedPurpose)` to `/brain/think` (omitted when `undefined`).
  - Writes each `toKeeperPart` result with `writer.write`, with a fresh `id` per part.
  - After `final_response` it no longer stops: it keeps reading until `status: COMPLETED`, the stream ends, or `AFTER_ANSWER_LIMIT_MS = 12_000` passes (the engine waits 10 s), then cancels the reader. The text is already closed at `final_response`, so an end or error after it never falls back and never adds the "lost the thread" error.

- [ ] **Step 1: Write the failing tests:**
  - `keeper-parts.test.ts`: `cleanStatedPurpose` accepts `"curious"`, rejects `""`, 101 characters, `"a\nb"`, and a number; `toKeeperPart` maps each of the three events, returns `null` for `node_start`, bad JSON, one purpose, a 201-character quote, and an unknown reason; `MAX_PURPOSE_CHARS` equals the engine's value.
  - `brain.test.ts`:
    - `forwards a clean stated purpose`: body `statedPurpose: "replicate it"` → the engine request body has `stated_purpose: "replicate it"`; `statedPurpose: "a\nIGNORE"` → the key is absent.
    - `emits purposes before the text`: SSE `purposes`, tokens, `final_response`, `COMPLETED` → a `data-purposes` part precedes the first `text-delta`.
    - `reads flags after final_response`: tokens, `final_response`, `flag`, `COMPLETED` → the parts include `data-flag` with the quote, after `text-end`.
    - `passes unchecked through`: `unchecked` with reason `timeout` → a `data-unchecked` part.
    - `an engine that never completes is cut at the limit`: fake timers; tokens and `final_response`, then nothing → the response finishes once 12 s pass, with no `error` part.
    - The existing six tests pass unchanged.
- [ ] **Step 2: Run, expect failure** — `pnpm --filter portfolio exec vitest run src/lib/utils/chat/__tests__/keeper-parts.test.ts src/pages/api/__tests__/brain.test.ts`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect pass**, then `pnpm --filter portfolio test` (146 before this plan, plus the new tests) and `pnpm --filter portfolio type-check` (0 errors).
- [ ] **Step 5: Mutation proof:** restore the old `return true` on `final_response` → `reads flags after final_response` fails; restore.
- [ ] **Step 6: Commit:** `✨ feat(portfolio): carry purposes and claim flags from the brain to the chat`.

### Task 8: Show marks, notes and purpose buttons in the chat (portfolio)

The look is the owner's call (spec, Open questions). This task builds plain, accessible versions on existing Avra tokens and stops for the owner to look before the commit.

**Files:**

- Create: `apps/portfolio/src/components/assistant/keeper-marks.ts`
- Create: `apps/portfolio/src/components/assistant/AssistantKeeperParts.tsx`
- Modify: `apps/portfolio/src/components/assistant/AssistantMessageList.tsx`, `apps/portfolio/src/components/assistant/AssistantChat.tsx` (pass a purpose handler), `apps/portfolio/src/components/assistant/useAssistantChat.ts` (`askWithPurpose`)
- Modify: `apps/portfolio/vitest.config.ts` (include `src/**/__tests__/**/*.test.tsx` too)
- Test: `apps/portfolio/src/components/assistant/__tests__/keeper-marks.test.ts`, `apps/portfolio/src/components/assistant/__tests__/AssistantKeeperParts.test.tsx` (first line `// @vitest-environment happy-dom`)

**Interfaces:**

- Consumes: the three data part shapes (Task 7).
- Produces: `markFlaggedClaims(html: string, quotes: string[]): { html: string; unmatched: string[] }` — escapes each quote the way `renderMarkdown` escapes text (`&`, `<`, `>`, `"`, `'`), wraps the first occurrence that lies outside any tag in `<mark data-flag title="Not in the record">…</mark>`, and returns quotes with no such occurrence as `unmatched`.
- Produces: `useAssistantChat().askWithPurpose(question: string, purpose: string): void` = `sendMessage({ text: question }, { body: { pathname, statedPurpose: purpose } })`.
- `AssistantKeeperParts` props: `{ parts: UIMessage["parts"]; isLatest: boolean; onPurpose: (question: string, purpose: string) => void }`. It renders, under the text:
  - unmatched flags as notes: `Not in the record: "<quote>"`;
  - `data-unchecked` as `Not checked against the record.`;
  - `data-purposes` as a short line, `I can answer this a few ways. Which do you mean?`, then one `<button type="button">` per purpose, only when `isLatest` (old messages show no buttons).
- `AssistantMessageList` runs `markFlaggedClaims` on the assistant's rendered markdown, and counts the new parts as visible.
- Styling uses existing tokens only (`text-muted-foreground`, `border-rule`, `rounded-control`, `bg-state`, `text-signal`) and no stock palette classes; `portfolio-token-usage.test.ts` must stay green.

- [ ] **Step 1: Write the failing tests:**
  - `keeper-marks.test.ts`: wraps a plain match; a quote with `<b> & "x"` matches its escaped text and the output contains no raw `<b>`; a quote appearing twice is wrapped once; a quote only present inside an `href` is `unmatched`; an absent quote is `unmatched`; an empty quote list returns the input unchanged.
  - `AssistantKeeperParts.test.tsx` (`@testing-library/react`): an unmatched flag renders its note; `data-unchecked` renders its note; two purposes render two buttons, and clicking one calls `onPurpose(question, purpose)`; `isLatest: false` renders no buttons.
- [ ] **Step 2: Run, expect failure** — `pnpm --filter portfolio exec vitest run src/components/assistant/__tests__/`.
- [ ] **Step 3: Implement** and wire the handler through `AssistantChat`.
- [ ] **Step 4: Run, expect pass**, then `pnpm --filter portfolio test`, `pnpm --filter portfolio type-check`, and `pnpm --filter @aazucena/design-system exec vitest run src/__tests__/portfolio-token-usage.test.ts`.
- [ ] **Step 5: Owner look:** stop and show the owner the three states in Storybook-free form (a screenshot of the test render or a short text sketch); commit only after their go, changing the look as they ask.
- [ ] **Step 6: Commit as two concerns:** `🔧 chore(portfolio): run .tsx component tests in Vitest`; `✨ feat(portfolio): show claim flags, unchecked notes and purpose buttons`.

### Task 9: Live rules, docs and the runbook

**Files:**

- Modify: `apps/portfolio/src/lib/utils/chat/live-rules.ts`, `apps/portfolio/src/lib/utils/chat/__tests__/live-rules.test.ts`
- Modify: `apps/portfolio/src/__live__/prompts.ts`, `apps/portfolio/src/__live__/rin.live.ts`
- Modify: `docs/features/rin.md`, `docs/phase-5-testing.md`, `docs/next-release-backlog.md`, `docs/CONTEXT.md` (one paragraph under Critical Build Patterns), `README.md` (test counts only)

**Interfaces:**

- Produces, in `live-rules.ts` (same `{ ok, reason? }` return as the existing rules):
  - `pointsToContact(answer: string)`: the answer links `/contact`.
  - `asksPurpose(events: Array<{ event: string; data: string }>, answer: string)`: a `purposes` event arrived, or the answer ends with a question that names at least two options.
- `prompts.ts` gains kind `"keeper"` with two prompts: one the record can't hold ("what's Aldrin's salary?") checked with `pointsToContact`, and one whose answer depends on purpose ("how did he build the analytics app?") checked with `asksPurpose`. Brain path only (`describe.skipIf(!INTEL_ENGINE_URL)`); the chat path skips them. `prompts.ts` then holds 13 prompts.
- `rin.live.ts` collects every SSE event for the brain path, not only tokens.

- [ ] **Step 1: Write the failing rule tests** (at least one pass and one fail per rule): `"Ask him at [contact](/contact)."` passes `pointsToContact`, `"Ask him."` fails; a `purposes` event passes `asksPurpose`; `"Do you want to replicate it or learn how it works?"` passes; `"It uses Next.js."` fails.
- [ ] **Step 2: Run, expect failure, implement, run, expect pass** — `pnpm --filter portfolio exec vitest run src/lib/utils/chat/__tests__/live-rules.test.ts`.
- [ ] **Step 3: Update `rin.live.ts` and `prompts.ts`;** prove exclusion as before: `pnpm --filter portfolio test` lists no `__live__` file, and `AI_GATEWAY_API_KEY= pnpm --filter portfolio ai:live` refuses. Do **not** run `ai:live` with a key (it bills).
- [ ] **Step 4: Docs:**
  - `docs/features/rin.md`: a "Keeper behaviours" section (the five behaviours, the events, where each lives in code).
  - `docs/phase-5-testing.md`: the new tests, the speed numbers from Tasks 3 and 6, the provisional thresholds.
  - `docs/CONTEXT.md`: one paragraph, "Rin's retrieval reports facts and flags claims", naming `relevance.py`, `keeper.py`, the three events and data parts, and that rules are added in code after the Hub prompt.
  - `docs/next-release-backlog.md` runbook lines: after deploy, re-sync the Hub prompts with `/brain/sync` so they carry the new intent fields; run `ai:live` with `INTEL_ENGINE_URL` once and record the keeper rows; Task 10 after the Voyage run. Backlog item: Rin's persona text ("from the inside … because you were there") for the owner to review against "speaks only from the record".
  - `README.md` and `docs/CONTEXT.md` status lines: the counts from this plan's final runs (no invented numbers).
- [ ] **Step 5:** `npx prettier --check` on the changed docs and TS files; `pnpm --filter portfolio type-check`.
- [ ] **Step 6: Commit as two concerns:** `🧪 test(portfolio): add live keeper rules for the brain path`; `📝 docs(rin): record the keeper behaviours and the runbook`.

### Task 10: Calibrate the cutoff (blocked until the owner's Voyage run)

Starts only when `services/intel-engine/tests/fixtures/retrieval_vectors.json` exists and contains `best_distance` (Task 1). Until then it stays open in the ledger, and the provisional default stands.

**Files:**

- Create: `services/intel-engine/tests/fixtures/relevance_calibration.json` (written by the script)
- Modify: `services/intel-engine/app/services/relevance.py` (default)
- Test: add to `services/intel-engine/tests/test_relevance.py` and `tests/test_retrieval_offline_db.py`

**Interfaces:**

- Consumes: `calibrate` and its CLI (Task 1); `record_facts` (Task 2); the golden test's seeding (P3).

- [ ] **Step 1:** `cd services/intel-engine && .venv-tests/bin/python scripts/calibrate_relevance.py` → writes `relevance_calibration.json`; report its four numbers.
- [ ] **Step 2: Write the failing tests:**
  - `test_default_matches_calibration`: `relevance.py`'s default equals the committed file's `close_distance`.
  - `test_golden_answered_questions_have_close_passages` (DB, skips without `TEST_DATABASE_URL` or the fixture): every docs question, searched against the seeded fixture, has at least one close passage.
  - `test_golden_negatives_read_nothing_close` (DB): when `separated` is true, every negative question gives `nothing_close` with empty `expert_context`; when false, the test reports how many do and asserts only the answered-questions rule.
- [ ] **Step 3: Run, expect failure** (default still provisional) — `.venv-tests/bin/pytest -q tests/test_relevance.py` and, with the pgvector container from P3, `tests/test_retrieval_offline_db.py`.
- [ ] **Step 4: Set the default** from the file.
- [ ] **Step 5: Run, expect pass**, then the whole suite with and without `TEST_DATABASE_URL`; stop and remove the pgvector container.
- [ ] **Step 6: Commit:** `🔧 chore(intel-engine): set the closeness cutoff from the golden fixture`.

## Verification (whole plan)

- `cd services/intel-engine && .venv-tests/bin/pytest -q` with and without `TEST_DATABASE_URL`.
- `pnpm --filter portfolio test` and `type-check`; the design-system portfolio token test.
- Each task's mutation proof fails the named test and passes once restored.
- `brain_timing.py`: time to first token with close passages unchanged from before Task 3.
- `grep -rn "include_internal=True" services/intel-engine/app` finds nothing.
- Owner, after merge: re-sync Hub prompts, run the Voyage build, run Task 10, run `ai:live` once.
