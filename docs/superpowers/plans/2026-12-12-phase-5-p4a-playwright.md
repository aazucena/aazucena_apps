# Phase 5 P4a: Playwright Foundations, Smoke and Core Specs — Implementation Plan

> Saved at execution start as `docs/superpowers/plans/2026-12-12-phase-5-p4a-playwright.md`. P4b (responsive, wcag-manual, seo, links, resilience, performance, headers, Argos visual) is a separate plan written after P4a.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Stop after each task for the owner's go.

**Context:** Phase 5 has unit, AI and Storybook tests but no end-to-end tests. The reactions plan showed why that matters: its worst bug (fresh answers never showed reactions) passed every task review because the tests faked a hook; only a test driving the real chat in a browser catches that class of bug. The spec (`docs/phase-5-testing.md`, Playwright section) is owner-approved; the owner split P4 into P4a and P4b, chose a fake Strapi server for CMS data, and chose dev servers for E2E both locally and in CI (2026-12-12).

**Goal:** Both apps get Playwright E2E: shared fixtures and constants in `@aazucena/config`, the 15 smoke tests, the `a11y`, `keyboard`, `assistant` and `realtime` specs, and an E2E job per app in CI on main, plus a tool-neutral `e2e-testing` agent skill that teaches any coding agent this repo's E2E rules.

**Architecture:** `@aazucena/config` exports the shared Playwright config factory, fixtures (`network`, `errors`, `axe`, `media`, `viewports`, `auth`) and the `a11y`/`viewports` constants Storybook also uses. Each app has `e2e/` with specs, `e2e/fixtures/` and `e2e/support/`; Playwright's `webServer` starts the app's dev server on a dedicated E2E port (and, for the portfolio, a tiny fake Strapi server serving committed JSON). No test reaches the network.

**Tech Stack:** `@playwright/test` 1.65 (Chromium only), `@axe-core/playwright` (owner-approved 2026-12-04, pinned to match axe-core 4.14), Node `http` for the fake Strapi, Vitest for the config package's unit tests, CircleCI.

**Spec:** `docs/phase-5-testing.md` (sections "Test file layout", "TypeScript rules for tests", "Who tests what", "Playwright", "Accessibility gate").

## Scope and timeline (reviewed with the owner, 2026-12-12)

Estimates from this branch's pace (P3: 7 tasks in a day; keeper: 9 in a day; reactions: 10 in about four days with UI looks).

| Plan                | Scope                                                                                                                                                           | Estimate                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| **P4a (this plan)** | Tasks 1–8 (Phase 5 spec) + Task 9 (skills framework, `e2e-testing`)                                                                                             | 2–4 days; Task 6 (a11y fixes) is the unknown |
| P4b                 | responsive, wcag-manual with `a11yProbes`, seo, links, resilience, performance (+ Lighthouse CI, size-limit), headers, Argos visual                             | 2–3 days                                     |
| P5                  | as specced: coverage baseline, status refresh, backlog entry; closes Phase 5                                                                                    | half a day to a day                          |
| After Phase 5       | testing toolkit plan (testing skills, Stryker/mutmut, fast-check/Hypothesis, Schemathesis); repo skills plan (building, conventions, Rin); Rin's Rive character | ordered by the owner then                    |

The branch stays unmerged through P4a (owner did not pick merging after P4a); P4a's CI jobs first run when it merges.

## Execution (owner, 2026-12-12)

Task by task. One task at a time: implementer, then task review, then fixes, then I report back to the owner with what changed, why, and proof (commands run, test output, screenshots where there is UI). The next task starts only on the owner's go. Nothing runs in parallel. Skills and tools below are written one per task too, in their own plans after Phase 5.

## Global Constraints

- Tests never touch the network: the `network` fixture aborts every request whose host is not `localhost`/`127.0.0.1`.
- Chromium only. E2E runs in CI on `main` only (`quality_gate`); never in `unit_tests`.
- Dedicated E2E ports so a running dev server is never reused by accident: portfolio `4329`, fake Strapi `1339`, analytics `8089`, dead ClickHouse/websocket port `1` (connection refused). `reuseExistingServer: false`.
- Dev servers everywhere: portfolio `astro dev --port 4329`, analytics `next dev -p 8089`. No production build in E2E (portfolio build OOMs locally).
- Specs live in `apps/<app>/e2e/*.spec.ts`, plus `e2e/fixtures/` and `e2e/support/`. Shared setup in `packages/config/src/playwright/`. Playwright fixtures use `test.extend<Fixtures>()`; `@aazucena/config/playwright` exports the `Fixtures` types.
- TypeScript: every e2e file sits in a program the workspace's `type-check` runs (the `tsconfig-coverage` guard); strict; no `any` (the existing `**/e2e/**/*.ts` ESLint override); `@ts-expect-error` only with a description.
- Tags: `@slow` tests are skipped by `e2e` and run by `e2e:full`. P4a writes no `@slow` tests except where noted.
- Accessibility gate: 0 `serious` or `critical` axe violations, light and dark. A page that fails is fixed in the same task, or recorded in `docs/phase-5-testing.md` "Accessibility gate" with an `axe.exclude` naming it (one line each).
- A bug in one component gets a Storybook play test; Playwright covers routing, data and several components together. Do not test the same thing twice.
- Analytics runs with a throwaway `ADMIN_PASSWORD`/`ADMIN_SECRET`/`WS_TOKEN_SECRET`, `CLICKHOUSE_HOST=http://127.0.0.1:1`, never real secrets.
- Memory: one app's E2E at a time locally, one workspace at a time, `--concurrency=2`; never touch `aazucena-*` containers; no Astro/Next/Storybook builds.
- Rin has no pronouns and speaks as "I"/"me" (test copy included).
- Commits: local, one concern each, emoji-first subject under 100 characters, explicit `git add <path>`, no AI attribution lines of any kind, never `--no-verify`, never push. Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json` or `apps/portfolio/.vitest/`.

## Decisions made while planning (my calls, for the owner to check)

1. **Eight viewports** (spec: "320x568 to 1920x1080"; owner, 2026-12-12: every size has a source): `phone-small` 320x568 (Playwright `iPhone SE`, WCAG reflow width), `phone` 390x664 (`iPhone 13`), `small` 640x800 (`sm` breakpoint), `tablet` 768x1024 (`iPad Mini`, `md`), `tablet-landscape` 1024x768 (`iPad Mini landscape`, `lg`), `laptop` 1280x720 (`Desktop Chrome`, `xl`), `desktop` 1536x864 (`2xl`), `desktop-wide` 1920x1080. The four device sizes carry their Playwright device name and emulate it (isMobile, hasTouch, deviceScaleFactor, user agent); the others are plain sizes. CI set: `phone`, `tablet`, `laptop`.
2. **a11y constants:** WCAG tags `['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']`; failing impacts `['serious','critical']`. Playwright uses them; Storybook keeps its full axe rule set (owner, 2026-12-12), so best-practice rules still run there.
3. **Realtime:** the spec says "RECONNECTING then OFFLINE". The client reconnects forever and goes OFFLINE only on `unauthorized`/`closed`. So the spec is pinned as two tests: logged in with a dead websocket → `RECONNECTING` shows and `OK LIVE` never shows in 15 s; logged out (token 401) → `OFFLINE`.
4. **Assistant:** both `/api/brain` and `/api/chat` are mocked in the browser with the same UI message stream, so the spec works whichever endpoint the env selects.
5. **`a11yProbes`** (reflow, text spacing, zoom) moves to P4b with `wcag-manual`.
6. **Agent skills** (owner, 2026-12-12): tool-neutral Agent Skills (open format, https://agentskills.io) live in `skills/<name>/SKILL.md` at the repo root, committed; `pnpm skills:sync` copies them into each agent tool's gitignored skills folder. P4a writes the framework and `e2e-testing` (Task 9). The rest of the catalog goes into its own plans after Phase 5 closes, not P5 (owner, 2026-12-12): a testing toolkit plan (the testing skills plus the new tools), then a repo skills plan (building, conventions, Rin). P5 stays as specced: coverage baseline, status refresh, backlog.

## New testing tools (owner-chosen, 2026-12-12; not in P4a; testing toolkit plan after Phase 5)

Each gets a docs check (official links, how it runs, cost, memory) and the owner's look before anything is built on it. None is added in P4a.

| Tool                                                                                                         | Use here                                                                                                                                                                | Lands in                                    |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Stryker (https://stryker-mutator.io), mutmut (https://mutmut.readthedocs.io)                                 | automated mutation testing, on demand per file, never in CI on this machine                                                                                             | toolkit plan, with `tdd` and `qa-checklist` |
| fast-check (https://fast-check.dev), Hypothesis (https://hypothesis.readthedocs.io)                          | property-based edge cases: emoji and reaction rules, slugs, validators                                                                                                  | toolkit plan, with `edge-cases`             |
| Schemathesis (https://schemathesis.readthedocs.io)                                                           | fuzz intel-engine and intel-bridge from their committed `openapi.json`; a CI job beside the service suites                                                              | toolkit plan, with `security-testing`       |
| Lighthouse CI (https://github.com/GoogleChrome/lighthouse-ci), size-limit (https://github.com/ai/size-limit) | measure the ROADMAP's Lighthouse 90+ and < 150 KB targets; CI only (needs a build)                                                                                      | P4b, `performance` group                    |
| MSW (https://mswjs.io)                                                                                       | held: revisit when the same fake API is needed in two places (e.g. analytics stories that fetch `/api/stats/*`, or shared Rin stream handlers for Storybook and Vitest) | backlog                                     |

## Agent skills catalog (owner-chosen, 2026-12-12)

Each is a short `skills/<name>/SKILL.md` holding the steps for one kind of task and linking to the source doc (CONTEXT.md stays the single source of facts). The descriptions in parentheses are my reading of the owner's new names, for the owner to check.

| Group       | Skill                         | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Testing     | `e2e-testing`                 | **P4a.** Playwright specs, fixtures, ports, fake Strapi, mocking Rin, axe gate, MCP walk-first, mutation proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Testing     | `unit-testing`                | Vitest and pytest layout, TS rules, `make<Thing>` helpers, network guard, counts in docs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Testing     | `ai-testing`                  | fake models, offline retrieval, red-team cases, live rules; `ai:live` never in CI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Testing     | `storybook-interaction-tests` | play tests, axe at `error`, the interaction-tests list, local fixtures, no CDN                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Testing     | `content-validation-testing`  | (CMS content, JSON fixtures and API payloads parsed through the app's own Zod validators; the CMS contract test; fake Strapi fixtures)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Testing     | `security-testing`            | (offline red-team, API guards and error codes, auth on routes, secret scan, security headers and CSP tests; the AI red-team tool question stays with the later security plan)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Testing     | `edge-cases`                  | (owner, 2026-12-12; my reading: finding the edge cases of a change before it is built or reviewed, in this repo's Review Focus style. Walks a fixed list of classes: empty and oversized input, Unicode and emoji graphemes, missing or stale stored state (localStorage, reloads), a service down or unconfigured (CMS, engine, ClickHouse, secrets unset), repeated and racing actions (double clicks), missing auth, slow cold starts, reduced motion and small viewports. Picks the five most likely to bite a person, names the expected behaviour, and pins each with a test in the task that owns the code. Reads the `## Edge cases` sections of the other skills as its source of past cases) |
| Testing     | `qa-checklist`                | (owner, 2026-12-12; my reading: the check before a change is handed to the owner. Tests, type-check and lint for each touched workspace with their output; the token and a11y guards; each new test's mutation proof; the `edge-cases` five pinned; UI changes screenshotted against the Figma frames (light and dark, collapsed and expanded where they exist); docs and test counts updated through `docs-sync`; owner runbook entries added; commits checked (one concern, no attribution, no excluded files); the report says what changed, why, and shows the proof)                                                                                                                              |
| Testing     | `tdd`                         | (this repo's red, green, mutation-proof loop; tool-neutral counterpart to the superpowers TDD skill)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Building    | `ui-component`                | CVA + `forwardRef`, Avra tokens, every variation with story and play test, Figma component, changeset, registry, token guard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Building    | `python-services`             | `.venv-tests` only, `openapi.json`, fakes, pgvector DB tests, `exec uvicorn`, one Docker service at a time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Building    | `clickhouse-migrations`       | `V###` files, grants, `mv_definer`, owner applies with `migrate.sh`, migration tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Building    | `cms-strapi`                  | two lockfiles and mirrored overrides, generated icon manifests, slug and testimonial rules, contract test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Building    | `propose-compatible-service`  | (a proposal checklist for a new `services/*` service: Dockerfile with `exec`, `/health`, intel-bridge monitors and `service-ids.json`, `openapi.json`, CI job with `skip_unless_changed`, health smoke, Railway, env example, secrets)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Building    | `propose-new-app`             | (a proposal checklist for a new `apps/*` app like portfolio or analytics: Avra tokens and the token guard, structural tokens, `vercel.json` headers and CSP with `deploy-config.test.ts`, preview rule, env-example test, Storybook usage scan, CI and turbo tasks)                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Building    | `propose-new-ecosystem-node`  | (a proposal for one of the ecosystem nodes in `docs/ecosystem/nodes/`: its single domain, the language chosen and why, the shared intelligence layer, subdomain, and the "core stack polished first" gate)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Conventions | `commits`                     | emoji-first, one concern, explicit `git add`, under 100 characters, no AI attribution, never `--no-verify`, files never staged; replaces `.claude/commands/commit.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Conventions | `writing-style`               | the rules in `docs/anti-ai-writing-style.md` for docs, PRs, UI copy and reports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Conventions | `docs-sync`                   | CONTEXT.md as source of truth; which status lines and counts to update; replaces `.claude/skills/doc-sync`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Conventions | `local-machine`               | `--concurrency=2`, no Astro/Next/Storybook builds, one workspace and one Docker service at a time, never touch `aazucena-*` containers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Rin         | `rin-keeper`                  | no pronouns, speaks as I/me, keeper rules in code, facts not verdicts, never please the visitor, reaction rules in two places, live rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Rin         | `owner-runbook`               | writing a batched owner runbook entry (pre-merge, merge, post-merge, env vars, checks)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The three `propose-*` skills write a proposal (a design doc for the owner), never the code.

**Every skill has an `## Edge cases` section** (owner, 2026-12-12): the inputs and conditions that bite in that domain in this repo, each as one line naming the case, what goes wrong, and what to do, with a link to the test or doc that pins it when one exists. Edge cases come from real incidents first (task reviews, the reactions bug B1, OOM crashes), then from the spec's Review Focus lists. The guard test requires the section with at least three entries.

## Review Focus

1. **A real network request slips through** (Google Fonts, `/_vercel/insights`, Sentry): it is aborted, and a test proves an external request is aborted, not served. → Task 2, `network fixture aborts external hosts`.
2. **Dev-server noise vs real errors:** an unexpected `console.error` or `pageerror` fails the test; only exact, listed patterns (Vite HMR, React dev hints) are allowed. → Task 2, `errors fixture fails on an unlisted console error`.
3. **Fake CMS fixtures drift from the schemas:** every fixture parses through the app's own Zod validator, so a stale fixture fails loudly. → Task 3, `strapi fixtures match the validators`.
4. **First-visit overlays block clicks** (preloader, Rin's hello bubble, the transparency overlay): a `seedVisitor` helper marks them seen; one smoke test runs without it to prove the overlays still close. → Task 3 (`seedVisitor`), Task 4 (`first visit: overlays close`).
5. **A fresh Rin answer shows its reaction bar; after reload it is read-only** (the reactions bug B1). → Task 7, `fresh answer shows a live reaction bar` and `reloaded answer is read-only`.

---

### Task 1: Shared `a11y` and `viewports` constants (Storybook uses the viewports)

**Files:**

- Create: `packages/config/src/a11y.ts`, `packages/config/src/viewports.ts`
- Modify: `packages/config/package.json` (exports `./a11y`, `./viewports`), `apps/storybook/.storybook/preview.tsx` (`parameters.viewport.options` from `viewports` only; its a11y config stays as is)
- Test: `packages/config/src/__tests__/a11y-viewports.test.ts`

**Interfaces (produces):**

- `WCAG_TAGS: readonly string[]` and `FAILING_IMPACTS: readonly ('serious'|'critical')[]` (Decision 2); `isFailing(impact: string | null | undefined): boolean`.
- `VIEWPORTS: Record<ViewportName, { width: number; height: number; label: string }>` (Decision 1); `type ViewportName`; `CI_VIEWPORTS: readonly ViewportName[] = ['phone','tablet','laptop']`; `toStorybookViewports(): Record<string, { name: string; styles: { width: string; height: string } }>`.

- [ ] **Step 1: Failing tests:** eight viewports, smallest `320x568`, largest `1920x1080`, sorted by width; `CI_VIEWPORTS` names exist; `toStorybookViewports()` gives `"390px"`-style strings; `isFailing('serious')` true, `'moderate'` false, `null` false; `WCAG_TAGS` includes `wcag2aa` and `wcag22aa`.
- [ ] **Step 2: Run, expect failure** — `pnpm --filter @aazucena/config exec vitest run src/__tests__/a11y-viewports.test.ts`.
- [ ] **Step 3: Implement**, add the exports, wire Storybook's viewports in `preview.tsx`.
- [ ] **Step 4: Run, expect pass**, then `pnpm --filter @aazucena/config test` and `type-check`, and `cd apps/storybook && pnpm exec vitest run --project=storybook stories/components/reaction-bar.stories.tsx` (one story file proves Storybook still runs with the new viewport presets).
- [ ] **Step 5: Commit:** `✨ feat(config): add shared a11y tags and viewport sizes`.

### Task 2: Playwright config factory and fixtures (`@aazucena/config`)

**Files:**

- Modify: `packages/config/src/playwright/base.ts`, `factory.ts`, `packages/config/package.json` (export `./playwright`; add `@axe-core/playwright` exact version matching axe-core 4.14 — check `npm view @axe-core/playwright versions`)
- Create: `packages/config/src/playwright/index.ts`, `fixtures.ts`, `network.ts`, `errors.ts`, `axe.ts`, `media.ts`
- Test: `packages/config/src/playwright/__tests__/` (Vitest for pure helpers), `packages/config/src/__tests__/playwright-config.test.ts`

**Interfaces (produces):**

- `base.ts`: `testDir: './e2e'`, Chromium project only, `grepInvert: /@slow/` unless `E2E_FULL=1`, `forbidOnly: !!CI`, `retries: CI ? 2 : 0`, `workers: CI ? 1 : 2`, reporter `CI ? [['junit',{outputFile:'test-results/junit.xml'}],['html',{open:'never'}]] : [['list'],['html',{open:'never'}]]`, `use.trace: 'on-first-retry'`, `use.viewport` = `VIEWPORTS.laptop`.
- `createPlaywrightConfig(options: Partial<PlaywrightTestConfig> & { port: number; webServer: PlaywrightTestConfig['webServer'] })` → sets `use.baseURL = http://localhost:<port>`, keeps base `projects` unless given, `webServer` entries default `reuseExistingServer: false`, `timeout: 180_000`.
- `network.ts`: `isLocalUrl(url: string): boolean`; fixture `network` (auto: true) routes `**/*`, aborts non-local with `'blockedbyclient'`, records `blocked: string[]`; `mockRoute(page, pattern, handler)` helper; `mockJson(page, pattern, body, status = 200)`.
- `errors.ts`: `isAllowedConsole(text: string, allow: RegExp[]): boolean`; fixture `errors` (auto: true) collects `console` errors and `pageerror`, fails the test after it ends unless allowed; option fixture `allowConsole: RegExp[]` (default `DEV_NOISE`: Vite HMR connect lines, React DevTools hint).
- `axe.ts`: fixture `axe` → `{ check(opts?: { include?: string; exclude?: string[] }): Promise<void> }` using `AxeBuilder` with `WCAG_TAGS`, failing only on `isFailing` impacts, message listing rule ids and targets.
- `media.ts`: `useMedia(page, { colorScheme?, reducedMotion? })`; fixture `viewport` helper `setViewport(page, name: ViewportName)`.
- `fixtures.ts`: `export const test = base.extend<Fixtures>({...})`, `export { expect }`, `export type Fixtures`.

- [ ] **Step 1: Failing unit tests:** `isLocalUrl` (localhost, 127.0.0.1, `data:`, `blob:` true; `fonts.googleapis.com`, `localhost.evil.com` false); `isAllowedConsole`; the factory sets `baseURL`, Chromium only, `grepInvert` present without `E2E_FULL` and absent with it, `reuseExistingServer:false`.
- [ ] **Step 2: Run, expect failure**, **implement**, **run, expect pass**; `pnpm --filter @aazucena/config test`, `type-check`, `lint`.
- [ ] **Step 3: Fixture proof (Playwright, no app):** `packages/config/src/playwright/__tests__/fixtures.e2e.ts` run with a throwaway config against `page.setContent`: `network fixture aborts external hosts` (an `<img src="https://example.com/x.png">` ends in `blocked`), `errors fixture fails on an unlisted console error` (uses `test.fail()`), `axe fixture fails on a serious violation` (an `<img>` without `alt`, `test.fail()`). Add a `test:fixtures` script running it; Vitest must not pick it up.
- [ ] **Step 4: Commit as two concerns:** `➕ chore(config): add @axe-core/playwright for page accessibility checks`; `✨ feat(config): add the shared Playwright config and fixtures`.

### Task 3: Portfolio E2E setup with a fake Strapi

**Files:**

- Delete: `apps/portfolio/tests/example.spec.ts`
- Modify: `apps/portfolio/playwright.config.ts`, `apps/portfolio/package.json` (`e2e`, `e2e:full`, `e2e:ui`), `apps/portfolio/tsconfig.json` or a `tsconfig.e2e.json` + `type-check` (so `e2e/**` is checked)
- Create: `apps/portfolio/e2e/support/fake-strapi.ts`, `apps/portfolio/e2e/fixtures/strapi/*.json`, `apps/portfolio/e2e/support/test.ts`, `apps/portfolio/e2e/__tests__/strapi-fixtures.test.ts`

**Interfaces:**

- Consumes: Task 2's `createPlaywrightConfig`, `test`.
- `fake-strapi.ts`: plain Node `http` server on `FAKE_STRAPI_PORT` (1339); routes `GET /api/<path>` to `e2e/fixtures/strapi/<path-with-slashes-as-__>.json` (query string ignored); unknown paths → 404 `{data:null,error:{status:404}}` and one log line `fake-strapi: miss /api/<path>` (so fallbacks still work and misses are visible); `GET /__health` → 200.
- Fixtures: exactly the paths the homepage, navigation, one blog post and one project request (find them by running the dev server once against the fake and reading the miss log). Content: the 8 homepage sections, the `main` navigation tree, one post `e2e-post`, one project `e2e-project`. Copy in plain English, Rin no pronouns.
- `playwright.config.ts` `webServer`: `[ { command: 'node --experimental-strip-types e2e/support/fake-strapi.ts', url: 'http://localhost:1339/__health' }, { command: 'astro dev --port 4329', url: 'http://localhost:4329/api/health', env: { STRAPI_URL: 'http://localhost:1339', STRAPI_TOKEN: 'e2e', PUBLIC_ANALYTICS_API_URL: '', PUBLIC_SENTRY_DSN: '', PUBLIC_USE_BRAIN_ENDPOINT: 'true', INTEL_ENGINE_URL: '' } } ]` (check Node 22's `--experimental-strip-types` works for this file; otherwise use `tsx` only if already installed).
- `e2e/support/test.ts`: re-exports `test`/`expect` plus `seedVisitor(page)` — sets `sessionStorage['portfolio-preloader-seen']='true'`, `localStorage['rin_popover_shown']`, `localStorage['rin_transparency_v1']='true'` via `addInitScript`.

- [ ] **Step 1: Failing fixture test** (Vitest): `strapi fixtures match the validators` — a table maps each fixture file to its `@aazucena/api` validator (`StrapiHomepageSchema` etc.); each parses; a fixture with no mapping fails the test.
- [ ] **Step 2: Implement** the server, fixtures, config and scripts; delete the example spec.
- [ ] **Step 3: Prove the wiring:** a temporary spec visiting `/` with `seedVisitor` sees `data-testid="section-hero"`; the fake's log shows no miss for the homepage; then delete the temporary spec (the smoke in Task 4 replaces it).
- [ ] **Step 4: Run** `pnpm --filter portfolio test`, `type-check`, `lint`.
- [ ] **Step 5: Commit as two concerns:** `🧪 test(portfolio): add a fake Strapi with schema-checked fixtures for E2E`; `🔧 chore(portfolio): point Playwright at the dev server and the fake Strapi`.

### Task 4: Portfolio smoke (10)

**Files:** Create `apps/portfolio/e2e/smoke.spec.ts`.

**Interfaces:** Consumes Task 3's `test`, `seedVisitor`; Task 2's `network`, `errors`, `setViewport`.

Selectors come from the code (aria-labels and `data-testid`s listed in the exploration notes in the task brief). Walk each flow with the Playwright MCP first; the MCP never runs in CI.

- [ ] **Step 1: Write the 10 tests** (spec list), each named exactly:
  1. `homepage loads` — `section-hero` visible, `<main id="main-content">` visible, skip link `Skip to main content` present.
  2. `inner pages render` — `/about`, `/blog`, `/projects`, `/experiences`, `/skills`, `/journey`, `/changelog`, `/support`: status 200, one `h1`, `nav[aria-label="Main"]`.
  3. `homepage section navigation` — `Go to about section` dot moves `aria-current="step"`; on `phone`, the FAB `section-nav-fab-trigger` opens and `section-nav-item-1` navigates.
  4. `dialogs open and close` — toolbar `Settings` and `Information` popovers open with focus inside and close with Escape; the mobile menu sheet (`navbar-mobile-toggle`) opens and `Close menu` closes it.
  5. `theme toggle on an inner page` — on `/about`, `Toggle theme` flips the `dark` class on `<html>` and persists across reload (`aazucena-theme`); on `/` the content wrapper stays dark.
  6. `phone layout` — on `phone`: no horizontal scroll (`scrollWidth <= innerWidth`), `navbar-mobile-toggle` visible, desktop links hidden.
  7. `contact form validation` — submit empty with `noValidate` → four `▲` errors with `aria-invalid="true"`; a valid form with `/_actions/contact` aborted → `#contact-error` shows (no real POST leaves the browser).
  8. `homepage scene` — default: `canvas` attached; with `reducedMotion: 'reduce'`: no `canvas`, page still works.
  9. `404 page` — `/does-not-exist` → status 404, `h1` `404`, a link home.
  10. `feeds respond` — `GET /rss.xml` 200 with `<rss`; `GET /sitemap.xml` 200 with `<urlset`; `GET /api/health` `{status:"UP"}`.
      Plus `first visit: overlays close` (Review Focus 4): no `seedVisitor`; the preloader ends and Rin's hello bubble can be dismissed.
- [ ] **Step 2: Run** — `pnpm --filter portfolio e2e smoke` until green; any failure that is a real site bug is reported to the controller, not hidden with `test.skip`.
- [ ] **Step 3: Mutation proof:** change `Go to about section` to a wrong label → test 3 fails; restore.
- [ ] **Step 4: Commit:** `✅ test(portfolio): add the ten smoke tests`.

### Task 5: Analytics E2E setup, smoke (5) and realtime

**Files:**

- Modify: `apps/analytics/playwright.config.ts` (replace the generator template with the factory), `apps/analytics/package.json` (`e2e`, `e2e:full`), analytics tsconfig so `e2e/**` is type-checked, `apps/analytics/.gitignore` (Playwright outputs)
- Create: `packages/config/src/playwright/auth.ts` (exported), `apps/analytics/e2e/support/test.ts`, `apps/analytics/e2e/smoke.spec.ts`, `apps/analytics/e2e/realtime.spec.ts`

**Interfaces:**

- `auth.ts`: fixture `auth` → `{ login(page): Promise<void> }` adds cookie `az_session=<E2E_ADMIN_SECRET>` for the base URL; `E2E_ADMIN_PASSWORD = 'e2e-password'`, `E2E_ADMIN_SECRET = 'e2e-secret'` constants (throwaway, not secrets).
- `webServer` (owner, 2026-12-13: the realtime happy path runs against the real websocket service): two entries. (1) `services/websocket` dev script (`tsx watch src/index.ts`, or `tsx src/index.ts` without watch), `env: { WS_ENV: 'development', WS_PORT: '3089', WS_TOKEN_SECRET: 'e2e-ws', WS_INTERNAL_SECRET: 'e2e-internal', WS_CORS_ORIGINS: 'http://localhost:8089' }`, `url: http://localhost:3089/health`. (2) `next dev -p 8089`, `url: http://localhost:8089/status`, `env: { ADMIN_PASSWORD, ADMIN_SECRET, CLICKHOUSE_HOST: 'http://127.0.0.1:1', WS_TOKEN_SECRET: 'e2e-ws', WS_INTERNAL_SECRET: 'e2e-internal', WS_URL: 'http://localhost:3089', NEXT_PUBLIC_WS_SERVER: 'http://localhost:3089', NEXT_PUBLIC_SENTRY_DSN: '', AI_GATEWAY_API_KEY: '' }`. Port `3089` is added to the dedicated E2E ports.

- [ ] **Step 1: Smoke tests, named exactly:** `status page renders publicly` (`SYSTEM_INTEGRITY_LAB` h1, `Health Check Unavailable` shown without ClickHouse); `dashboard routes show the login overlay` (`/`, `/traffic`, `/ai/trajectories` → dialog `Authentication required`); `a wrong secret is refused` (`#auth-key` wrong → `▲ ACCESS_DENIED`, field cleared); `the right secret shows the shell` (`e2e-password` → overlay gone, `nav[aria-label="Primary"]`, fault notes like `Trend data unavailable` instead of a crash); `logs API needs a session` (`GET /api/stats/logs` → 401 `{"error":"Unauthorized"}`).
- [ ] **Step 2: Realtime tests** (Decision 3, plus the happy path, owner 2026-12-13): `logged out, the badge goes OFFLINE` (`▲ OFFLINE` within 10 s, never `OK LIVE`); `logged in, the badge goes OK LIVE` (real token, real websocket service); `an emitted event reaches the dashboard` (POST `http://localhost:3089/emit` with `x-internal-secret: e2e-internal` and an event the dashboard renders live — find the consumer through `useSocketListener`/`realtime-rooms.ts` and assert the page shows it); `logged in with a dead websocket, it reconnects` (block the socket for that test: route `http://localhost:3089/socket.io/**` to abort and use `context.routeWebSocket` to close it, since Socket.IO tries HTTP polling before the WebSocket; `◆ RECONNECTING` within 15 s, `OK LIVE` never in 15 s); `@slow` `the badge recovers when the server comes back` (unblock the routes; back to `OK LIVE`).
- [ ] **Step 3: Run** `pnpm --filter analytics e2e` until green; `pnpm --filter @aazucena/config test`, analytics `test`, `type-check`, `lint`.
- [ ] **Step 4: Mutation proof:** set `ADMIN_PASSWORD` in the config to another value → `the right secret shows the shell` fails; restore.
- [ ] **Step 5: Commit as three concerns:** `✨ feat(config): add the analytics auth fixture for Playwright`; `✅ test(analytics): add the five smoke tests`; `✅ test(analytics): check the realtime badge and live events against the websocket service`.

### Task 6: `a11y` and `keyboard` specs (both apps)

**Files:** Create `apps/portfolio/e2e/a11y.spec.ts`, `apps/portfolio/e2e/keyboard.spec.ts`, `apps/analytics/e2e/a11y.spec.ts`, `apps/analytics/e2e/keyboard.spec.ts`; modify `docs/phase-5-testing.md` "Accessibility gate" only if a known issue is recorded.

- [ ] **Step 1: a11y:** `axe.check()` on every page template, in `light` and `dark` (`useMedia` plus the stored theme): portfolio `/`, `/about`, `/blog`, `/blog/e2e-post`, `/projects`, `/projects/e2e-project`, `/experiences`, `/skills`, `/journey`, `/contact`, `/support`, `/changelog`, `/404`; analytics `/status`, the login overlay, the shell after login (`/`, `/ai/trajectories`). Test names: `<path> has no serious violations (<mode>)`.
- [ ] **Step 2: keyboard:** portfolio — `Rin's panel traps focus and returns it` (Tab to `Chat with Rin`, Enter opens the region, Tab cycles inside, Escape closes the transparency overlay then the chat, focus returns to the trigger); `mobile menu traps focus and returns it`; `toolbar Settings popover closes with Escape`; `skip link moves focus to main`. Analytics — `login overlay keeps focus inside` and `Show password toggles the field type`.
- [ ] **Step 3: Run both apps** (one at a time). For each failure: fix it if it is a small markup fix in the app or `@aazucena/ui` (then the matching Storybook story must still pass), otherwise record it under "Accessibility gate" with an `axe.exclude` naming the rule and target. List every fix and exclusion in the task report.
- [ ] **Step 4: Commit:** one commit per fix (`♿ fix(<scope>): …`), then `✅ test(portfolio): add page accessibility and keyboard specs` and `✅ test(analytics): add page accessibility and keyboard specs`.

### Task 7: `assistant` spec (portfolio, mocked stream)

**Files:** Create `apps/portfolio/e2e/assistant.spec.ts`, `apps/portfolio/e2e/support/rin-stream.ts`.

**Interfaces:**

- `rin-stream.ts`: `uiStream(parts: UiChunk[]): string` builds the browser-facing stream (`data: <json>\n\n` per chunk, then `data: [DONE]\n\n`); `answer(text: string, opts?: { trajectoryId?: string; reactionToken?: string; extra?: UiChunk[] }): UiChunk[]` (`start`, `text-start`, `text-delta`, `text-end`, optional `data-trajectory`, `finish`); `mockRin(page, chunks | (body) => chunks)` routes both `**/api/brain` and `**/api/chat` with headers `content-type: text/event-stream`, `x-vercel-ai-ui-message-stream: v1`, and records request bodies; `mockReactions(page)` routes `**/api/reaction`, `**/api/reaction/confirm`, `**/api/reaction/top` (records bodies, answers like the engine: `{emojis, visitor_score}`).
- Check the exact chunk shapes against `apps/portfolio/src/pages/api/__tests__/brain.test.ts` before writing the helper.

- [ ] **Step 1: Tests, named exactly:**
  - `asks and shows the answer` — type in `Message Rin`, send; the answer text renders; the request body holds the question.
  - `fresh answer shows a live reaction bar` (Review Focus 5) — answer with `data-trajectory`; group `Reactions` visible with an enabled `Add reaction`; clicking `👍` sends `{action:"add", emoji:"👍"}` to `/api/reaction` and the chip shows pressed.
  - `reloaded answer is read-only` — reload; the bar shows the stored chips and no buttons.
  - `the next message carries unread reactions` — react `🤔`, ask again; the second request body has `reaction.emojis` `["🤔"]`.
  - `reading choices answer the reading` — the second reply includes `data-reaction-reading` (`mode:"reading"`, two meanings); clicking one posts `/api/reaction/confirm` with that meaning and sends it as the next message.
  - `a single emoji message shows as a big emoji` — send `😂`; it renders without a bubble fill, labelled `Sent 😂`.
  - `a failed reply offers retry` — route answers 500 → `▲ Rin couldn't reply. Try again.` and `Retry` resends.
- [ ] **Step 2: Run** `pnpm --filter portfolio e2e assistant` until green. A failure that is a real bug goes to the controller with the trace, not a skip.
- [ ] **Step 3: Mutation proof:** in `useReactions.get`, return `live: false` (the B1 bug) → `fresh answer shows a live reaction bar` fails; restore.
- [ ] **Step 4: Commit:** `✅ test(portfolio): drive Rin's chat and reactions end to end`.

### Task 8: E2E in CI and the docs

**Files:**

- Modify: `.circleci/config.yml` (replace the `test_portfolio` and `test_analytics` echo placeholders), `packages/config/src/__tests__/circleci-config.test.ts`, `turbo.json` (`e2e`: `cache: false`, `outputs: []`, `passThroughEnv` keeps `PLAYWRIGHT_*`, add `E2E_FULL`), `docs/phase-5-testing.md` (Playwright section, Plans table: P4 → P4a built / P4b next, counts), `README.md` and `docs/CONTEXT.md` (Phase 5 status line), `ROADMAP.md` (same status line)

**Interfaces:**

- `test_portfolio` / `test_analytics`: `node-large-executor`; steps: attach workspace (as `test_storybook`), `pnpm --filter <app> exec playwright install chromium --with-deps`, `pnpm turbo e2e --filter=<app>`, `store_test_results: { path: apps/<app>/test-results }`, `store_artifacts: { path: apps/<app>/playwright-report }`. `test_portfolio` stops depending on `build_portfolio` (dev server, no build); both require `build_packages`. Main only (`quality_gate`); not in `unit_tests`.
- Config test pins: both jobs exist in `quality_gate` only, use `node-large-executor`, run `playwright install chromium`, run `pnpm turbo e2e --filter=<app>`, store results and artifacts.

- [ ] **Step 1: Failing config test** (the four pins above), **run, expect failure**, **change the config**, **run, expect pass**; `pnpm --filter @aazucena/config test`.
- [ ] **Step 2: Local CI dry run:** with `CI=1`, run `pnpm turbo e2e --filter=portfolio` then `--filter=analytics` (one at a time); record durations and test counts.
- [ ] **Step 3: Docs:** Playwright section gets what was built (fixtures, specs, counts, ports, how to run `e2e` / `e2e:full`, the fake Strapi), the eight viewports and a11y constants, the Plans table row split into P4a (built) and P4b (next: responsive, wcag-manual with `a11yProbes`, seo, links, resilience, performance, headers, Argos visual); README, CONTEXT and ROADMAP status lines updated to match. `npx prettier --check` on changed files.
- [ ] **Step 4: Commit as two concerns:** `👷 ci: run Playwright E2E for portfolio and analytics on main`; `📝 docs(phase-5): record P4a's E2E setup and split out P4b`.

### Task 9: The `e2e-testing` agent skill

**Files:**

- Create: `skills/e2e-testing/SKILL.md`, `skills/README.md` (the full catalog above: name, one-line purpose, status `written` or `planned`), `scripts/skills-sync.mjs`, `packages/config/src/skills.ts`, `packages/config/src/__tests__/skills.test.ts`
- Modify: root `package.json` (`skills:sync`), `.gitignore` (each tool's synced skills folder, if not already ignored), `docs/phase-5-testing.md` (one line pointing to the skill)

**Interfaces:**

- `SKILL.md` frontmatter: `name: e2e-testing`, `description: Use when writing or fixing Playwright E2E tests in the portfolio or analytics apps` (third person, says when to use it). Body under ~150 lines, linking to `docs/phase-5-testing.md` sections instead of repeating them. `## Edge cases` lists at least: first-visit overlays block clicks (`seedVisitor`); dev-server console noise vs real errors (`allowConsole`, exact patterns only); `.env` values overriding E2E settings (set them in `webServer.env`; process env wins); a running dev server on the usual port (dedicated E2E ports, `reuseExistingServer: false`); a fake CMS fixture drifting from the schema (the validator table); a hook faked in a unit test hiding a wiring bug (B1: drive the real chat); emoji text is graphemes, not characters (👨‍👩‍👧 is one); the homepage without CMS data renders only its exit section; `astro dev` cold start is slow (180 s `webServer` timeout); the realtime client reconnects forever, so OFFLINE needs a refused token. Then: where specs and fixtures go; the shared fixtures and what each does; ports and `webServer`; the fake Strapi and how to add a fixture (with its validator row); `seedVisitor`; mocking Rin with `mockRin`/`mockReactions`; the axe gate and how to record a known issue; walk the flow with the Playwright MCP first; a mutation proof per new test; `e2e` vs `e2e:full`; never reach the network, never real secrets.
- `skills.ts`: `listSkills(root): SkillInfo[]` (`{ name, path, description }`), `referencedPaths(markdown: string): string[]` (backticked repo paths and `pnpm` script names).
- `scripts/skills-sync.mjs`: copies every `skills/<name>/` into each target folder from `SKILL_TARGETS` (exported from `skills.ts`), replacing old copies; `--check` exits 1 when a copy is stale.

- [ ] **Step 1: Check the targets against official docs** before writing `SKILL_TARGETS`: the project skills folder that Claude Code, Codex and Gemini CLI each read, with the doc URL for each in `skills/README.md`. A tool with no documented project skills folder is left out and named in the report (new-tools rule: links first, nothing built on a guess).
- [ ] **Step 2: Failing guard tests** in `skills.test.ts`: every `skills/*/SKILL.md` has `name` equal to its folder, a `description` starting with `Use when`, and an `## Edge cases` section with at least three entries; every path and `pnpm` script it references exists (`referencedPaths`); a fixture skill citing `e2e/missing.ts` fails.
- [ ] **Step 3: Run, expect failure**, **write the skill, helpers and sync script**, **run, expect pass**; `pnpm --filter @aazucena/config test`; `pnpm skills:sync` then `pnpm skills:sync --check` exits 0.
- [ ] **Step 4: Proof it works:** a fresh subagent given only "add a Playwright test that the 404 page links home, using the repo's e2e-testing skill" writes a passing spec without reading `docs/phase-5-testing.md` directly; the spec is then deleted (it duplicates smoke test 9). Record what it got wrong and tighten the skill once.
- [ ] **Step 5: Commit as two concerns:** `✨ feat(config): add tool-neutral agent skills with a sync script and guard`; `📝 docs(skills): add the e2e-testing skill`.

## Verification (whole plan)

- `pnpm --filter @aazucena/config test`, `type-check`, `lint`; `pnpm --filter @aazucena/config test:fixtures` (the three fixture proofs).
- `pnpm --filter portfolio e2e` and, separately, `pnpm --filter analytics e2e`: all green, Chromium, no `@slow`; `pnpm --filter portfolio test` and `type-check`; analytics `test` and `type-check`.
- No external request reaches the network in any spec (the `network` fixture's `blocked` list is the evidence; the fixture proof covers it).
- Each task's mutation proof fails its named test and passes once restored.
- The Storybook story file run in Task 1 still passes with the shared viewports.
- `pnpm skills:sync --check` exits 0, and the skills guard passes.
- After merge (owner): the first `quality_gate` on main runs `test_portfolio` and `test_analytics`; the Playwright report is in the job's artifacts.
