# Rin as keeper: retrieval that knows its edges

**Status:** design, 2026-12-07. Owner-approved direction: approach B, relevance floor first.
**Philosophy:** this design comes out of the owner's "it depends" discussion. In the owner's words, Rin "keeps the record and guides people through it, a keeper".

## Intent

Rin should answer the way Istoria does in the owner's reference: from the record only, without pleasing the person asking, honest about where the record stops, and teaching the visitor how to find things rather than handing over conclusions.

The owner's starting point: language models lack judgment. They assume they can read intent between the lines and don't notice where their reading stops. So Rin's standard can't be left to the model's judgment. Where a decision can be measured (how strong retrieval was, whether a claim is in the record), it is made in code. The model shapes the wording.

## What Rin does (owner decisions, 2026-12-07)

1. **Answers from the record and credits it.** Each claim traces to a source the visitor can open.
2. **Holds a fixed line.** What is never told stays untold, whoever asks and why. This already lives in code: `internal` rows never come back from retrieval, and the experts don't reveal spend or internals. Nothing in this design moves it.
3. **Names what an answer depends on, and asks.** When the likely purposes behind a question (replicate, curiosity, evaluate) would change the answer, Rin says it sees more than one reason someone might ask, names them, and asks. Owner: this is "the honest version, as long as it says so". When the purposes wouldn't change the answer, Rin answers. Rin never picks a purpose silently.
4. **Marks the record's edges.** When the record half covers a question, Rin says what it holds and where it stops, and links the nearest sources. When the record doesn't hold it, Rin says so and points to Aldrin and the sources. "Points to" means a link to `/contact` or the contact form the visitor fills in; Rin never sends a message for them (P3's tool guards already enforce visitor-typed email and one submission per request).
5. **Streams, then flags.** Words appear as they are written. When the grounding check finishes, any claim the record doesn't support is flagged so the visitor knows.

## Goals, non-goals, anti-goals

- **Goals:** the five behaviours above on the brain path (`/api/brain` → intel-engine), each proven by an offline test; retrieval changes measured with P3's golden retrieval check.
- **Non-goals:** the chat path's own retrieval (`/api/chat`, the fallback) beyond what it shares; multi-turn memory; a new model or fine-tuning; the full security pass.
- **Anti-goals:** Rin guessing a visitor's purpose without saying so; Rin filling a gap in the record; a check that makes the first word slower for every visitor; Rin acting for the visitor (sending, submitting) when it should point.

## Constraints

- Owner chose speed earlier: the answer streams, and the truth check runs in the background (service performance plan, 2026-12-06). This design keeps the first word as fast as today, except for the retry in step 2, which happens only when nothing in the record is close.
- Rin has no pronouns and speaks as "I" and "me"; Aldrin is "he".
- Tests never touch the network; fake models from `services/intel-engine/scripts/perf/fakes.py` and P3's portfolio helpers.
- No new tools or dependencies.
- The golden retrieval fixture (`services/intel-engine/tests/fixtures/retrieval_vectors.json`) doesn't exist until the owner's one Voyage run (backlog: "P3 AI tests (owner runbook)"). Steps 1 and 2 are calibrated and measured with it, so they are built after it exists.

## Approaches considered

- **A. Prompt-led.** Rewrite Rin's prompt to name dependencies, mark edges and point to sources; the truth check returns per-claim flags. Smallest change, but it leaves the standard to the model's judgment, which the sycophancy research says drifts toward pleasing. Rejected for that reason.
- **B. Steps in the brain, rules in code where possible.** Chosen by the owner. Each behaviour is a measurable step; the model only writes.
- **C. A self-reflecting model (Self-RAG style).** Needs fine-tuning and self-hosting; Claude through the AI Gateway can't be trained this way, and Modal hosting is held. Rejected.

## Design (approach B), in build order

### 1. Record facts, not verdicts

**Owner, 2026-12-07 (plan review):** a strong/weak/none label "really provides the assumptions to the intent of the prompt": the same passage can serve one visitor's purpose and not another's, so a verdict on relevance silently picks a purpose. Retrieval reports "only facts about the record until they state why/how/what and the other rationales", and after they do, it stays with facts: "facts only, the visitor decides".

`retrieve_knowledge` (`services/intel-engine/app/core/brain.py:470`) keeps fetching the top 5 and reports facts from the cosine distances the retriever already returns (`retriever.py`, `distance`), which measure closeness in wording and nothing more:

- **close passages:** the chunks within `CLOSE_DISTANCE`, each with its source, title, link and distance;
- **nearest distance:** the best match's distance, recorded even when it is not close;
- **experts answered:** whether any expert returned a section (the record is docs plus experts, owner 2026-12-07);
- **nothing close:** no close passage and no expert answer.

Chunks beyond `CLOSE_DISTANCE` are dropped before the answer step. The facts go into the graph state as `record_facts` and into the `RETRIEVE_CONTEXT` step's observation. No field says whether the record answers the visitor.

`CLOSE_DISTANCE` is a config value (environment, with a default), chosen from the golden fixture: record the best-match distance for questions the record answers and for those it doesn't, and set the cutoff where they separate, or at the largest answered distance when they overlap, so no answered question reads as "nothing close". The calibration script and its output are committed.

**Unanswerable questions (my call):** about eight questions the record doesn't answer go in their own file, `tests/fixtures/retrieval_negatives.json`, before the owner's first Voyage run, so the same paid run embeds them. `retrieval_questions.json` is capped at 20 questions and feeds the Voyage-vs-Qwen gate, which negatives would distort. The frozen fixture holds about a third of the public chunks, so offline distances run larger than production; the cutoff is set generously and rechecked in the owner's live run.

### 2. One retry when nothing is close

When nothing is close, the brain rewrites the query once and searches again, keeping the result with the smaller nearest distance. Never more than one retry. The rewrite is a short model call that only happens when nothing is close, so other questions pay nothing.

**Measuring (my call):** the replay embedder has no vector for a rewritten query, so offline tests check the mechanics only (a retry happens when nothing is close, at most once, the closer result is kept). The effect on recall is measured in the owner's live run.

### 3. Purpose check inside the intent step

`analyze_intent` (`brain.py:397`) already makes one model call. Its JSON output gains two fields:

- `stated_purpose`: the purpose the visitor actually stated, or `null`.
- `candidate_purposes`: the purposes that would lead to different answers (empty when they wouldn't).

If `stated_purpose` is `null` and there are two or more candidates, the answer step names them and asks, rather than answering one. This adds output tokens to an existing call, not a new call. Only a stated purpose may shape the answer.

**How the visitor answers (owner, 2026-12-07): clickable purposes.** `/api/brain` sends the engine only the last message and the brain keeps no thread, so a typed reply would arrive without its question. Instead the brain emits the candidates as a `purposes` event; the portfolio turns it into a data part, and the chat shows one button per purpose. A click resends the original question with the purpose stated (for example `stated_purpose` in the request body). The purpose is always stated by the visitor, never inferred, and no memory is added.

**Prompts in code (my call):** production pulls `portfolio-intent-analyst` and `portfolio-assistant` from the LangSmith Hub when `LANGCHAIN_API_KEY` is set, so prompt-only changes could pass offline tests and be ignored in production. The intent fields are enforced by parsing in the intent node, and the strength-dependent answer rules are appended in code by the answer node, so the Hub can't override them. The code fallback gains its missing `{context}`. Re-syncing the Hub prompts (`/brain/sync`) is an owner runbook line.

### 4. Facts in the answer; the visitor decides

The answer step receives `record_facts`. The rules it follows, added in code:

- Answer only from the close passages and expert sections, and cite each source.
- Say what the record holds near the question, never whether it fully answers the visitor's need: that is the visitor's call.
- When the visitor has stated a purpose, use it to choose which facts to show first, and still let the visitor judge whether they serve it. **(My call:)** a stated purpose is added to the search text, so the closeness facts are about the question and the purpose together.
- When nothing is close, the answer says so and points to Aldrin (`/contact`). **(My call:)** this line is written in code when the model's answer lacks a `/contact` link, so it holds whatever the model writes.

### 5. Stream, then flag

The truth check (`run_validator`, `brain.py:527`) changes from one VALID/INVALID verdict to a list of claims the record doesn't support, each with a short quote of the claim. Today it compares the answer with the experts' output only; it now reads the experts and the retrieved docs together (the record is both). Claims from a source with no link (career tables, the stack manifest) count as supported and are credited by name, for example "from Aldrin's career record" (owner, 2026-12-07). The brain emits one `flag` event per unsupported claim, then `COMPLETED`.

Today the portfolio stops reading at `final_response` (`apps/portfolio/src/pages/api/brain.ts:136`), and the check finishes after it. So:

- the engine keeps the stream open after `final_response` until the check finishes or a time limit passes (default 10 s), then sends `COMPLETED`;
- the portfolio keeps reading until `COMPLETED` (or the limit), turns each `flag` into a custom data part on the UI message stream, and then closes;
- the chat renders flagged claims as marks with a short "not in the record" note. The look of the mark is the owner's call (see Open questions);
- **if the check times out or fails, the visitor is told (owner, 2026-12-07):** the brain sends an `unchecked` event, and the message gets a small "not checked against the record" note, so silence never reads as verified;
- **a flag whose quote can't be matched to the text (my call)** appears as a note under the message, never dropped.

The verdict still goes to analytics as a `VALIDATE_OUTPUT` step. P3's disconnect fix stays: the check is scheduled before `final_response` is sent, so a visitor who leaves early still gets it recorded.

## Measuring

- **Retrieval (steps 1, 2):** P3's golden check, hit@5 and MRR, plus the share of unanswerable questions that read as "nothing close" while no answered question does.
- **Behaviour (steps 3–5):** offline tests with fake models: no stated purpose plus divergent candidates means the answer asks; nothing close means the edge statement and the `/contact` pointer; an unsupported claim produces a `flag` event and a rendered mark.
- **Live (owner-run):** new `ai:live` prompts for each behaviour, scored by fixed rules (no model judging a model).
- **Speed:** P3's timing harness (`scripts/perf/brain_timing.py`): first word unchanged when passages are close; the retry cost reported separately.

## Left to the builder

File layout, names, the exact threshold calibration script, test names, the rewrite prompt's wording, and how the data part is typed in the AI SDK.

## Open questions for the owner

- **The look of the marks and notes** (flagged claim, "not checked", purpose buttons): decided when the chat UI is built, against the Avra tokens.
- **Rin's persona text** says Rin knows the work "from the inside … because you were there". That reads as embellishment next to "speaks only from the record"; worth a look when the prompt rules are written.
