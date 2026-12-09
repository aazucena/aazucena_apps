# Visitor reactions on Rin's answers

**Status:** design, 2026-12-07. Owner-chosen approach: A (through intel-engine), with Frimousse for the emoji menu. Built after the keeper retrieval plan (`docs/superpowers/plans/2026-12-07-rin-keeper-rag.md`), whose purpose-button and data-part patterns it reuses.

## Intent

Visitors react to Rin's answers the way people react in Discord, and the reactions feed the trajectory reward, so the owner can see in analytics how answers landed (owner, 2026-12-07). Today every trajectory's reward is a fixed number per step (intent 0.1, experts 0.4, retrieval 0.5, answer 1.0, truth check 1.0), so the Trajectories page measures nothing about the visitor. A visitor's reaction becomes the first real outcome on it.

The keeper standard holds: reactions never change how Rin answers, and Rin never tries to please. Reading a reaction is a judgment the model lacks the means to get right on its own (the owner's "it depends" point), so Rin says its reading back and the visitor confirms or corrects it with a click.

## What happens (owner decisions, 2026-12-07)

1. **The visitor reacts.** A row of the most-used reactions across all visitors (from analytics), then a menu of more emojis, limited to the ones the visitor's device can draw. 👍 and 👎 are part of the set.
2. **Reactions stack like Discord.** A visitor can add several different reactions to one answer and click one again to remove it.
3. **Rin does nothing when a visitor reacts. It records.** Rin responds only when the visitor types their next message.
4. **Rin's next answer opens with its reading** of the reaction(s) on its previous answer, so the visitor can correct it, then answers the new message.
5. **Once the meaning is settled, Rin can react to the visitor's message and/or use emojis in its answer** where they fit. Rin's Rive face shows the matching emotion (`RIN_EMOTIONS`, 22 emotions; the `.riv` file isn't hosted yet, so the face follows when it is).

## Goals, non-goals, anti-goals

- **Goals:** the five behaviours on brain answers; the reaction, Rin's reading and the visitor's confirmation stored apart, so analytics can show how often Rin's readings were right; a real reward on trajectories.
- **Non-goals:** reactions changing retrieval or answers; reactions on the visitor's own messages by other visitors; logins; moderation tooling.
- **Anti-goals:** Rin answering a reaction on its own (it waits for the visitor to type); Rin's reading treated as fact; Rin's own reactions or emojis scoring Rin's answers; a sad face aimed at a visitor who gave 👎.

## Constraints

- Rin has no pronouns and speaks as "I" and "me"; Aldrin is "he".
- `/api/brain` sends the engine only the last message, and the brain keeps no memory. Anything Rin needs from earlier must travel with the request, stated by the visitor's own actions.
- Analytics routes are behind the `az_session` login except those listed in `ALWAYS_PUBLIC` in `apps/analytics/src/proxy.ts`.
- New tool: Frimousse (https://frimousse.liveblocks.io/, MIT, docs show v0.4.0). Owner-approved 2026-12-07. Its defaults: emoji data from `https://cdn.jsdelivr.net/npm/emojibase-data` (the portfolio's report-only CSP already allows `cdn.jsdelivr.net`), unsupported emojis hidden (`emojiVersion` defaults to the browser's newest supported version), `onEmojiSelect`, `Search`, skin tones, unstyled.
- Tests never touch the network; P3's portfolio network guard stays on.

## Approaches considered

- **A. Through intel-engine (chosen).** The portfolio's `/api/reaction` hands each reaction change to a new engine route, which records it on the trajectory with the same telemetry that writes every other step. Rin's reading, its own reactions and its emojis all come out of the brain, like the purposes and flags in the keeper plan.
- **B. All in the portfolio.** The portfolio asks the AI Gateway for the reading and posts to analytics directly. Fewer moving parts, but a second writer to trajectories and Rin's prompts split across two places. Not chosen.
- **Menu:** Frimousse (chosen: React, unstyled, hides unsupported emojis by default), emoji-picker-element (a web component that also hides unsupported emojis; styling through its own variables), or our own list and canvas check (more upkeep).

## Design

### 1. Reacting (portfolio)

Under each of Rin's brain answers: the quick row, then a "more" button that opens the Frimousse menu in a popover. Selected reactions show under the answer as chips; clicking a chip removes it.

- **Quick row (my call):** 👍 and 👎 pinned first, then the four most-used other reactions from analytics. Until there is data, a starter set fills those four: 🤔 💡 😂 ❤️.
- **Stacking rules (my calls):** 👍 and 👎 cancel each other (picking one removes the other); everything else stacks; at most 5 reactions per answer per visitor.
- **Which answers:** only brain answers. The brain path is what production uses (owner, 2026-12-06: `PUBLIC_USE_BRAIN_ENDPOINT` is set). Answers from the chat fallback get no reaction controls in this version.
- **The answer's id reaches the browser (fix, my call):** the engine sends `trajectory_id` in `final_response`, but `/api/brain` drops it today. The engine adds a signed token, `reaction_token` = HMAC-SHA256 of the trajectory id with a new `REACTION_SECRET`, and `/api/brain` writes both as a `data-trajectory` part. Only a visitor who was served the answer holds a valid token, so rewards can't be posted against guessed ids (they are `brain_` plus 6 hex digits).
- **Identity:** an anonymous id per browser (random, kept in `localStorage`), so stacking and limits work without a login. It's never shown and never linked to the contact form.
- Each add or remove calls `POST /api/reaction` with `{ trajectoryId, reactionToken, visitorId, emoji, action: "add" | "remove" }`.

### 1b. The components live in `@aazucena/ui` (owner, 2026-12-07)

The reaction controls are general enough for the library, so they're built in `packages/ui`, and the portfolio only wires them to `/api/reaction`. Owner rule: a component added to the UI package ships **in multiple variations, with tests, Figma and Storybook stories**. For these components that means:

- **Components:** `ReactionBar` (quick row, "more" button, chips), `ReactionChip`, `EmojiPicker` (Frimousse wrapped in the library's `Popover`), and `ChoicePrompt` (a line of text with two or three choice buttons, used for Rin's reaction reading; the keeper plan's purpose buttons can move onto it later). Frimousse becomes a dependency of `@aazucena/ui`, not of the portfolio. The components hold no fetching or reward logic: data in through props, choices out through callbacks.
- **Variations (owner, 2026-12-07: the emoji picker is included in full, and the AI components get a bubble variation):** each component's props are its variants, built the library's way (CVA + `forwardRef` + `cn()`, Avra tokens only): size `sm` / `md`; for `ReactionChip`, selected and unselected, with and without a count; for `ReactionBar`, empty, with reactions, at the cap (the "more" button disabled with a reason), and read-only (old messages); for `EmojiPicker`, loading, search with no results, skin tones on and off, and a `bubble` variation: a compact picker anchored to an AI chat bubble (the library's `ChatBubble`, assistant role), sized for the chat panel; for `ReactionBar`, also a `bubble` variation: a bare row of `sm` chips placed under a `ChatBubble`, outside it, that opens the `bubble` picker upward; for `ChoicePrompt`, two and three choices, and a chosen state.
- **Tests:** Storybook interaction tests for every variation (play functions run in the browser with axe at `error`, as the library does today), including keyboard use: Tab to each control, Enter or Space to toggle a chip, Escape to close the menu, arrow keys in the menu grid. Pure logic (stacking, the 👍/👎 cancel, the cap, emoji validation) gets unit tests in the portfolio and the engine, where it runs.
- **Storybook:** one Gold Standard story file per component in `apps/storybook/stories/components/` (JSDoc, `autodocs`, `argTypes` with `table.category`), a story per variation (the `EmojiPicker` included), and a composed "AI message bubble with reactions" story: an assistant `ChatBubble` with the `bubble` `ReactionBar` and its picker open.
- **Figma (drawn 2026-12-07, before any code):** on the Avra file's Core kit page, Dark board, with every variant instanced on the Light board: `ReactionChip` (Size sm/md × State Default/Selected; text properties Emoji and Count, boolean Show count), `ReactionAdd` (State Default/Disabled), `ReactionBar` (Variant Default/Bubble × State Empty/WithReactions/AtCap/ReadOnly, built from chip and add instances), `EmojiPicker` (Variant Default/Bubble × State Ready/Loading/NoResults; boolean Skin tones) and `ChoicePrompt` (Choices 2/3 × State Open/Chosen), all bound to the Avra variables (the WEB code syntax names `@aazucena/ui` uses). The composed example sits on Patterns → Sheet 5 / AI & system (dark and light), drawn in Rin's real chat with the library `ChatBubble` and `ChatAvatar` (both added to Core kit): collapsed (`floating`, 320 × 480) with reactions and with the compact picker open, and expanded (`fullscreen`) with the whole loop: the older answer's reactions read-only, Rin's reading with the choice made, Rin's 💡 under the visitor's next message, and the quick row on the latest answer. **Placement (owner, 2026-12-07): reactions sit outside the bubble, directly under it** (`ChatContent` > `ChatBubble` + `ReactionBar variant="bubble"`, a bare row of `sm` chips), not in `ChatActions`. Rin's reaction sits under the visitor's bubble the same way. **Alignment (owner, 2026-12-07):** the reaction bar under Rin's bubble is right-aligned to the bubble; Rin's reaction under the visitor's bubble is right-aligned, labelled `Rin reacted` (changed 2026-12-09, section 4c). The picker opens upward from the add button and stays inside the chat panel. The code mirrors these variant names.
- **Add button icon (owner, 2026-12-07):** before an emoji is chosen, the add button shows `Smile` from `@aazucena/icons` (mynaui), not a system emoji, so it looks the same on every device. Figma: `Icon/Smile` on the Primitives page.
- **Release:** a changeset for `@aazucena/ui` (minor), and the registry rebuilt (`pnpm --filter @aazucena/ui build:registry`).

### 2. Recording (intel-engine)

A new route, `POST /brain/reaction` (behind `X-API-Key`, like every engine route), checks the `reaction_token`, validates the emoji and applies the change.

- **State lives in the engine's Postgres (my call).** The brain keeps no memory and telemetry is fire-and-forget, so a table `visitor_reactions (trajectory_id, visitor_id, emoji, added_at)` holds the current set per answer and visitor; the cap, the 👍/👎 cancel and the "final set" are computed from it.
- **Analytics gets every change (my call).** Each add and remove also goes to analytics as a new ingest type, `visitor_reaction`, into a new ClickHouse table `visitor_reactions_log` (a `V###` migration, applied by the owner with `migrate.sh`). Trajectory steps are grouped by `step_index`, one row per index, so reactions don't go in as steps, where they would collapse.
- **Emoji check without a new dependency (my call).** A Python module holds the Unicode `Extended_Pictographic` and emoji-component ranges, generated from Unicode's `emoji-data.txt` by a committed script; a valid reaction is one grapheme of those code points, at most 16 bytes.
- **Limits (my call):** no portfolio route has rate limiting today, and there is no Redis, so the engine enforces them from the same table: at most 5 reactions per answer per visitor, and at most 60 changes per visitor id per hour. A browser that clears its id gets a new allowance; this is a soft limit, accepted for a reaction feature.

**Reward: a separate visitor score (owner, 2026-12-07).** The Trajectories page gets a "visitor" column next to the fixed total, which stays as it is. Per answer, the visitor score runs from −1 to +1: the average of what the visitor stated, where 👍 = +1, 👎 = −1, and each confirmed reading is +1 (positive), 0 (neutral) or −1 (negative). One answer can't pile up points. Other reactions count only once their reading is confirmed; an answer with nothing stated has no visitor score (shown as empty, not 0).

### 3. The quick row (analytics)

A new public analytics route, `GET /api/stats/reactions/top` (added to `ALWAYS_PUBLIC`), returns only the most-used emojis and their counts over the last 30 days, at most 8, cached for an hour. No visitor ids, no trajectories, nothing else.

### 4. Rin's reading, in its next answer

The portfolio keeps, per answer, the visitor's current reactions and whether Rin has read them yet. When the visitor sends their next message, `/api/brain` attaches the unread reactions on Rin's previous answer: `{ trajectoryId, emojis: [...], answerExcerpt }` (the excerpt is the first 500 characters of that answer, so the brain has context without memory). 👍 and 👎 alone need no reading and aren't sent. **(My call:)** only the previous answer's reactions are read; reactions on older answers, or on answers reloaded from saved history, are recorded but never read, so only their thumbs count.

The intent step reads the reactions together with the excerpt and returns one reading of the set, plus two or three alternative meanings, each tagged positive, neutral or negative. The brain emits them as a `reaction_reading` event before the answer's first token, carrying the earlier answer's `trajectory_id` and token so a confirmation lands on the right trajectory; the reading is recorded as a `READ_REACTION` step on the new trajectory, naming the earlier one; the answer opens with the reading in Rin's voice ("You reacted 🤔 to my last answer. Was it unclear?"), and the chat shows one button per meaning. A click calls `POST /api/reaction/confirm` with `{ trajectoryId, visitorId, meaning, tone }`, recorded as a `VISITOR_REACTION_CONFIRMED` step that sets the reward. Rin's reading itself is recorded on the trajectory as Rin's, apart from the reaction and the confirmation.

### 4b. Big emoji messages, and no assumed intent without words (owner, 2026-12-07)

**Big emoji messages.** A visitor can send a message made only of emojis (1 to 3 of them, no other text; my call). Only a message of exactly one emoji expands (owner, 2026-12-09): the chat shows it big (about 48 px), with no bubble, right-aligned like the visitor's other messages, and Rin's reaction can sit under it. Two or three emojis stay in a normal visitor bubble. Either way the rules below apply. It counts as **both**: it is recorded as a reaction on Rin's previous answer (same validation, stacking, cap and 👍/👎 cancel as a reaction added from the bar), and Rin answers it like any message. In `@aazucena/ui` this is a `big` variation of the visitor's message, with its own Figma component, stories and tests.

**No assumed intent without words.** If the visitor has been communicating only through emojis, Rin cannot know what they mean, whatever the emoji usually conveys (owner: "we cannot assume, we do not know what's the intent"). A streak (owner: "when they haven't typed words recently"; my call for "recently") is: the visitor's current message and their previous message contain no words; a first message that is emoji-only also counts. The portfolio holds the conversation, so it works out the streak from the visitor's own messages and sends `context: "worded" | "emoji_only"` with the request.

- **In a streak, Rin offers no reading.** The opening line is written in code, not by the model: `I can't tell what {emojis} means on its own. Which is closer?` The model supplies two or three possible meanings, shown as equal buttons in the order given, plus "Something else" (which focuses the composer). Rin answers no content question it would have to invent; the rest of the answer is withheld until the visitor clicks or types words.
- **With words recently,** section 4 stands: Rin offers its reading plus alternatives, because the words around the reaction give it something to read.
- **Settling:** in a streak, only a click or a worded message settles a reading. Until then Rin neither reacts nor uses emojis (section 5).
- **Reward:** a clicked meaning is the visitor's statement and counts as in section 2; an unclicked emoji counts only if it is 👍 or 👎.

### 4c. The look (owner, 2026-12-09)

Decided against the Figma frames: chips show no counts (a visitor sees only their own reactions); unselected chips are outlines with no fill and selected chips carry the signal tint, so the quick row and the visitor's reactions read as one component; Rin's reading line sits on its own line, with the choice buttons right under it and the rest of the answer below, in the same bubble; hovering or focusing a chip shows a tooltip in Rin's voice, `Rates my answer. I won't ask about it.` on 👍/👎 and `I'll ask what you meant in my next reply.` on any other emoji (a line under the chips read awkwardly, and "read back" is our word, not a visitor's) The tooltip points at its chip, and every tooltip takes the panel look from Figma; Rin's reaction sits right-aligned under the visitor's bubble as `Rin reacted` and one chip.

### 5. Rin reacts, and uses emojis

After the reading is settled, Rin's answer may react and use emojis. **(My call, from the owner's "when it has been determined"):** settled means the visitor clicked a meaning, or sent another message with words without clicking (an emoji-only message never settles a reading, section 4b); the portfolio sends `reading_settled: true` with that next request, so the earliest answer that reacts is the one after the reading. Rin's answer may then:

- add **one reaction** to the visitor's message, chosen by the model and checked in code against the same emoji validation; sent as a `rin_reaction` event and shown on the visitor's message;
- use **emojis in its text** where they fit, under a new voice rule added in code: at most two per answer, never in place of words, never to soften a correction.

Rin's face takes the emotion that matches its own reaction. **(Fix, my call:)** `set_emotion` exists only on the chat path as a model tool call; the brain sends an `emotion` event, `/api/brain` writes it as a `data-emotion` part, and `useAssistantChat` reads it alongside `tool-set_emotion`. Rin's reactions and emojis are never part of the reward.

**Keeper rule (my call):** Rin's reactions express how Rin received the message. They never praise to please, and a 👎 gets an honest acknowledgement, not a sad face aimed at the visitor.

## Measuring

- Offline tests, fake models: a reaction records a step and nothing streams; stacking and the 👍/👎 cancel; the sixth reaction is refused; the next request carries unread reactions and the brain emits `reaction_reading` before the first token; a confirm sets the reward; Rin's reaction passes emoji validation or is dropped; the emoji voice rule reaches the model.
- Analytics: share of readings confirmed vs corrected (how often Rin read the reaction right), reward per trajectory.
- Live (owner-run `ai:live`): one prompt with a reaction attached, checked by fixed rules (the answer opens with a reading, ≤ 2 emojis).

## Left to the builder

File layout, names, the reaction chip and popover markup (Avra tokens only), how the anonymous id is generated, the exact reading prompt wording, the ClickHouse query for the top list.

## Open questions for the owner

- **The look** of the quick row, chips, popover and reading buttons: decided when the chat UI is built, against Avra.
- **Starter set and cap:** 🤔 💡 😂 ❤️, and 5 reactions per answer, are my picks.
