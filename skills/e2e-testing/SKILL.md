---
name: e2e-testing
description: Use when writing or fixing Playwright E2E tests in the portfolio or analytics apps
---

# E2E testing (Playwright)

Specs run against a dev server in Chromium, with no real network and no real secrets. Setup, counts and the group list are in `docs/phase-5-testing.md` (section "Playwright"); this file holds the steps and the traps.

## Where things go

- Specs: `apps/portfolio/e2e/*.spec.ts` and `apps/analytics/e2e/*.spec.ts`. Support code in `apps/portfolio/e2e/support/` and `apps/analytics/e2e/support/`. A test of the support code itself goes in the app's `__tests__` folder under `e2e` (for example `apps/portfolio/e2e/__tests__/e2e-env.test.ts`).
- Import `test` and `expect` from the app's `test.ts` in its support folder (`apps/portfolio/e2e/support/test.ts`, `apps/analytics/e2e/support/test.ts`), never from `@playwright/test`. They carry the shared fixtures.
- Pages to cover: `apps/portfolio/e2e/support/pages.ts` (`E2E_PAGES`). Add a page there, and the page-wide specs pick it up.

## Shared fixtures

All live in `packages/config/src/playwright/` and apply to every test.

- `network` (automatic): aborts any non-local request and records it in `blocked`. A spec never reaches Google Fonts, Sentry or Vercel insights.
- `errors` (automatic): fails the test on a `console.error` or `pageerror` that no pattern allows. Allow one with `test.use({ allowConsole: allowConsole(/exact message/) })`.
- `failures` (automatic): fails on a response with status 400 or above. Declare expected ones with `test.use({ expectedFailures: expectFailures({ ... }) })` (`packages/config/src/playwright/network.ts`).
- `axe`: `await axe.check({ include, exclude })` scans with the WCAG tags (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) and fails on serious or critical impact.
- `useMedia` and `setViewport` / `viewportOptions` (`packages/config/src/playwright/media.ts`): color scheme, reduced motion and the shared viewport names from `packages/config/src/viewports.ts`.
- `auth.login(page)` (analytics, `packages/config/src/playwright/auth.ts`): sets the session cookie instead of typing into the login form.

## Ports and servers

Each app uses its own E2E ports so a running dev server is never reused: portfolio 4329 with a fake Strapi on 1339, analytics 8089 with the real websocket service on 3089. `webServer` sets `reuseExistingServer: false` and a 180 s timeout (`packages/config/src/playwright/factory.ts`). Configs: `apps/portfolio/playwright.config.ts`, `apps/analytics/playwright.config.ts`.

## Console noise and expected failures (portfolio)

- Start every portfolio spec with `test.use({ allowConsole: allowConsole(...PORTFOLIO_CONSOLE_NOISE) })`, from `apps/portfolio/e2e/support/noise.ts`. It holds the two exact messages the dev server always logs: "Telemetry config is not set..." on each page, and "Transition was aborted because of invalid state. ViewTransition opt-in disabled" after a client-side link click. Add more patterns after the spread, one per known message.
- A page that answers 404 fails the `failures` fixture unless the test declares it: `test.use({ expectedFailures: expectFailures({ url: /\/404$/, status: 404 }) })`. The 404 page is `E2E_NOT_FOUND_PAGE` and the content pages are `E2E_PAGES`, both in `apps/portfolio/e2e/support/pages.ts`.

## Fake Strapi (portfolio)

`apps/portfolio/e2e/support/fake-strapi.ts` serves the JSON in `apps/portfolio/e2e/fixtures/strapi/`. To add a fixture: put the JSON file there, map it to its Zod validator in `apps/portfolio/e2e/__tests__/strapi-fixtures.test.ts` (the `VALIDATORS` table), and run that test. A fixture with no row, or one the validator rejects, fails the test.

## First-visit overlays

Call `seedVisitor(page)` (exported by `apps/portfolio/e2e/support/test.ts`) before `page.goto`. It marks the preloader, Rin's hello bubble and the transparency notice as seen. Keep one test that runs without it, to prove the overlays still close.

## Mocking Rin

`apps/portfolio/e2e/support/rin-stream.ts`: `answer(text, opts)` builds the stream parts, `uiStream(parts)` serializes them, `mockRin(page, ...)` answers `/api/brain` (the route the app uses with `PUBLIC_USE_BRAIN_ENDPOINT=true`) and `/api/chat`, and `mockReactions(page)` answers the reaction routes and records each call. Drive the real chat UI against these; do not fake hooks.

## Workflow

1. Walk the flow with the Playwright MCP first (navigate, snapshot, click), so the locators come from the real page. Prefer roles and labels over CSS. The page must come from the E2E setup, not your dev server: start what the `webServer` block in `apps/portfolio/playwright.config.ts` starts (from `apps/portfolio`: `FAKE_STRAPI_PORT=1339 node e2e/support/fake-strapi.ts`, and `astro dev --port 4329 --ignore-lock` with the env from `apps/portfolio/e2e/support/env.ts`), then open `http://localhost:4329`. Stop both when done.
2. Write the test. Keep it to one behavior.
3. Mutation proof: break the code the test guards (or flip its assertion), watch the named test fail, restore, watch it pass. Put the failing line in the report.
4. Record a known axe issue only with an `exclude` that names it, plus a line under "Known issues" in `docs/phase-5-testing.md`.

## Running

- Heavy: `astro dev` plus Chromium. Run one spec: `pnpm --filter portfolio e2e e2e/smoke.spec.ts`, or add `--grep "name"`. Do not put `--` before the file: the filter is then ignored and the whole suite runs. Stop other dev servers first.
- On a low-memory machine set `E2E_WORKERS=1`.
- `pnpm --filter portfolio e2e` (or `analytics`) skips tests tagged `@slow`; `pnpm --filter portfolio e2e:full` (`E2E_FULL=1`) runs them. From the root, `pnpm turbo e2e --filter=<app>` is what CI runs. CI runs both apps on main only.

## Edge cases

- First-visit overlays block clicks. Symptom: a click times out on an element that exists. Call `seedVisitor`; one smoke test runs without it.
- Dev-server console noise looks like a failure. Allow only exact messages with `allowConsole(/^exact text$/)`, never a broad pattern like `/error/`; the `errors` fixture exists to catch the rest.
- A variable in `webServer.env` wins over the local `.env`, because Vite and Next never override a variable already in the process environment. A key that is not pinned there comes from the local `.env`. Set every key the app reads in `webServer.env` (`apps/portfolio/e2e/support/env.ts`, `apps/analytics/e2e/support/env.ts`), so a local `.env` cannot leak in.
- A dev server already running on the usual port gets reused and serves the wrong data. Use the dedicated E2E ports and `reuseExistingServer: false`.
- A fake CMS fixture drifts from the schema and the page renders defaults without saying so. Every fixture has a validator row in `apps/portfolio/e2e/__tests__/strapi-fixtures.test.ts`.
- A hook faked in a unit test hides a wiring bug. In the reactions bug (B1), fresh answers never showed a reaction bar and unit tests passed because they faked `useReactions`. Only the spec that drives the real chat caught it: "fresh answer shows a live reaction bar" in `apps/portfolio/e2e/assistant.spec.ts`.
- Emoji text is graphemes, not characters. The family emoji is one grapheme but several code points, so `.length` counts and slices are wrong. Use `Intl.Segmenter` in assertions.
- The homepage without CMS data renders only its exit section. Test the other sections through the fake Strapi fixtures, not the bare page.
- `astro dev` cold start is slow, and the first page compile can time out a test. The `webServer` timeout is 180 s and the portfolio warm-up (`apps/portfolio/e2e/support/warm-up.ts`) visits the pages first; add new pages to `E2E_PAGES`.
- The realtime client reconnects forever, so it never reaches OFFLINE by itself. Make the token request refuse (401) to show OFFLINE.
- A test that reaches the network passes locally and fails in CI. Check `network.blocked` stays empty for the flow; never use real secrets or keys.
