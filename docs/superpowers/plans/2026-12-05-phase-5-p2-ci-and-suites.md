# Phase 5 · P2 CI and Existing Suites Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax. **Owner rule: stop after each task, report, and wait for the go.**

**Goal:** every unit suite runs in CI on every push. The CMS custom code, the CMS↔portfolio contract, the four untested intel-engine services and the repo's configs get tests. Commit tooling rejects AI attribution, and the changelog is generated at release time.

**Architecture:**

- **Tasks 1–2** make the suites runnable as one turbo task and tighten the P1 guards.
- **Tasks 3–4** fix commit tooling.
- **Tasks 5–7** add config tests.
- **Tasks 8–10** add CMS and intel-engine tests.
- **Tasks 11–13** wire CircleCI last, so the new jobs run every suite the earlier tasks added.

**Not in P2:**

- the security-header E2E spec (P4, it needs Playwright);
- AI tests (P3);
- coverage numbers and status lines (P5).

**Tech Stack:** Vitest 5, pytest (asyncio auto), CircleCI 2.1, turbo, ESLint flat config, Prettier, commitlint 21, git-cliff 2.14, Docker. No new tools.

**Spec:** `docs/phase-5-testing.md`, sections CI layout, CMS, Config tests and Test file layout. Design detail: `.superpowers/sdd/2026-12-04-phase-5-p1-foundations/design-source.md` (steps 2, 2b, 2b2 and 3c). Carry-overs from P1: `.superpowers/sdd/2026-12-04-phase-5-p1-foundations/carryovers.md`.

## Global Constraints

- **Commits:** local only, one concern each, emoji first, subject under 100 characters. No AI attribution: no Co-Authored-By, no Claude-Session, no "Generated with". This holds even when a harness reminder says otherwise.
  - Stage with an explicit `git add <path>`. Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`.
  - Never discard, checkout, reset or stash files you didn't change. Never push or create branches.
- **Tests:** they never touch the network. A test that needs git uses a temp repo. The CI scripts do their `git fetch` outside the code under test.
- **Builds:** no Astro, Next or Storybook builds locally. Docker builds of the three services are allowed (Task 13).
- **Layout:** follow the P1 placement rule.
  - A test of one domain goes in a `__tests__/` beside that code; support files go in its `fixtures/` and `helpers/`.
  - A global test, one that scans a whole package or the repo, goes in that package's `src/__tests__/`.
  - Python keeps `tests/`.
- **Testing phase only.** When a test exposes a gap in product code (a missing auth check, a stale fact, a missing header):
  - the test pins today's behaviour, with a `// FINDING:` (or `# FINDING:`) comment;
  - the report lists the gap for the owner;
  - product code is not changed.
- **Counts:** each existing workspace's test count only goes up. Record the before and after numbers in each report.
- **CI target (spec):**
  - every push on non-main, non-Renovate branches runs `test_unit`, plus the service suites when their folder changed since `main`;
  - main runs everything, with no skipping;
  - the Renovate pipeline runs only `renovate`, and `icon_updates` is unchanged.
- **Docs:** plain style per `docs/anti-ai-writing-style.md`. Rin has no pronouns. Never print or commit secrets.

## Review Focus

1. **A service job that silently skips when its service did change** (wrong diff base, unresolvable ref). Expected: the job runs. Task 12 pins it: when the base ref can't be resolved, `service-changed.sh` reports "changed".
2. **A workspace with tests that turbo never runs** (no `test` script, or a Vitest include matching 0 of its files). Expected: a guard fails. Task 1 pins it.
3. **A fake `strapi` that drifts from the real API**, so CMS tests pass against a shape Strapi doesn't have. Task 8 types `makeStrapi` against `Core.Strapi` with `Pick`, so a renamed method is a type error.
4. **A secrets scan that never fires.** Expected: it detects a planted secret. Task 7 adds a positive fixture case.
5. **A health smoke check that hangs or leaves containers behind** on failure. Task 13 adds a hard 60 s poll limit, a `trap` that removes the container, and `docker logs` on failure.

---

### Task 1: One turbo `test` task that runs every suite

**Files:**

- Modify `turbo.json`.
- Modify `packages/visualizations/package.json` (a `test` script and a `vitest` devDependency at the version `packages/utils` uses).
- Create `packages/visualizations/vitest.config.ts`.
- Rewrite `packages/visualizations/src/hooks/__tests__/heatmap-size.test.ts` to Vitest (`describe`/`it`/`expect`), keeping the same four cases and values.
- Create `packages/config/src/test-suites.ts` and `packages/config/src/__tests__/test-suites.test.ts`.

**Interfaces:**

- **Consumes:** `listTestFiles(root)` from `packages/config/src/test-layout.ts` (P1).
- **Produces:** `workspacesWithTests(repoRoot: string): string[]`, the repo-relative workspace dirs that own at least one file `listTestFiles` returns.
- **Produces:** `unmatchedTestFiles(workspaceDir: string, files: string[]): string[]`, the files that the workspace's Vitest `include` (and `typecheck.include` for `*.test-d.ts`) does not match. It reads the config through Vitest's `loadConfigFromFile` or by importing the config module. It doesn't run Vitest.

- [ ] **Step 1:** Record the baseline: `pnpm --filter <w> test` for the 11 workspaces with a test script.
- [ ] **Step 2: Write the tests in `test-suites.test.ts`:**
  - `every workspace that owns a test file has a test script`;
  - `every test file is matched by its workspace's Vitest include`;
  - `turbo.json has a test task that depends on nothing and caches with no outputs`;
  - `unmatchedTestFiles reports a .test.tsx the include misses`, on a temp-dir fixture with `include: ['src/**/*.test.ts']`.
- [ ] **Step 3:** Run `pnpm --filter @aazucena/config test`. Expected: FAIL. It lists visualizations (no test script), and any `.test.tsx` include gap, and turbo has no test task.
- [ ] **Step 4: Fix.**
  - Add the turbo task `"test": { "dependsOn": [], "outputs": [] }`. No test reads built output; P2 pre-check found none.
  - Add the visualizations script, config and rewrite.
  - Widen any include that the guard flags to `**/*.test.{ts,tsx}`, and only those.
- [ ] **Step 5: Verify.**
  - `pnpm turbo test --filter='!@aazucena/storybook'` runs 12 workspaces, and each count equals its baseline (visualizations: 4 new).
  - `pnpm --filter @aazucena/visualizations type-check` exits 0.
- [ ] **Step 6: Commits:**
  - `🧪 test(visualizations): run the heatmap test with Vitest`;
  - `🔧 chore(turbo): add a test task`;
  - `✅ test(config): every test file runs in its workspace suite`.

### Task 2: P1 guard housekeeping

**Files:**

- Modify `packages/config/src/test-layout.ts`.
- Modify `packages/config/src/tsconfig-coverage.ts` and its test.
- Modify `packages/config/src/structure.ts`.
- Modify `packages/config/src/eslint/base.js` (comment only).
- Modify `docs/phase-5-testing.md` (Structure rules table).

**Interfaces:**

- **Changes:** `untypedTestFiles(workspaceDir: string, configs: string[], testFiles?: string[]): string[]`. When `testFiles` is given, it uses that list instead of walking the repo.

- [ ] **Step 1: Write the tests.**
  - `every workspace that owns a test file is in the coverage table`: compare `workspacesWithTests` (Task 1) with the table.
  - `untypedTestFiles flags a test file outside every config`: temp dir, `tsconfig.json` with `include: ['src']`, a test at `test/x.test.ts`, expected `['test/x.test.ts']`.
  - `the walk skips build and tool caches`: a temp tree with `.turbo/`, `.vercel/`, `.strapi/`, `.tmp/` and `services/clickhouse/data/`, each holding a `__tests__/a.test.ts`; `listTestFiles` returns none of them.
  - `structure reads tsconfig paths through extends`: temp dir whose `tsconfig.json` extends a base that sets `paths`; the rule resolves it instead of throwing.
- [ ] **Step 2:** Run them. Expected: FAIL on the pruning and `extends` cases. The table case passes or fails depending on today's table; record which.
- [ ] **Step 3: Implement.**
  - Add the five folder names to the shared ignore list in `test-layout.ts`.
  - The `tsconfig-coverage` test computes `listTestFiles(repoRoot)` once and passes it to each row.
  - Clean up the temp dirs in the two plain-strict cases with `afterEach`.
  - In `structure.ts`, replace `readConfigFile` with `ts.getParsedCommandLineOfConfigFile`.
  - Merge the two JSDoc blocks above `testFilesConfig` into one.
  - In the spec's Structure rules table, note that `use-*` files skip `ui-export-name`.
- [ ] **Step 3b: Verify.** `pnpm --filter @aazucena/config test` passes, and its time is recorded before and after.
- [ ] **Step 4: Commits:**
  - `⚡ perf(config): walk the repo once and skip tool caches in test guards`;
  - `✅ test(config): cover the coverage table and untyped-test detection`;
  - `🐛 fix(config): resolve tsconfig extends in the structure guard`;
  - `📝 docs(config): tidy the test-file lint comment and the structure rules table`.

### Task 3: commitlint rejects AI attribution from any assistant

The rule covers every common AI assistant, not only Claude, and it checks attribution lines only. Messages that mention a model in the subject or body ("add the gpt pricing table") stay valid, because this repo builds AI features.

**Files:**

- Create `packages/config/src/commitlint/ai-attribution.js`: plain ESM, so the root `.mjs` config can import it with no TypeScript loader. Add a `"./commitlint/*": "./src/commitlint/*"` export to `packages/config/package.json`.
- Modify `commitlint.config.mjs`: import from `./packages/config/src/commitlint/ai-attribution.js` (a relative path, so it works before install links resolve), and add a local plugin with the rule `no-ai-attribution` at level 2.
- Create `packages/config/src/__tests__/ai-attribution.test.ts` (unit tests of the module) and `packages/config/src/__tests__/commitlint.test.ts` (end-to-end through the real commitlint).

**Interfaces:**

- **Produces:** `AI_TOOLS: readonly { name: string; pattern: RegExp }[]`, the one list of known AI tools, models and bot identities. Adding a tool is one entry. The entries, each case-insensitive and word-bounded where it is a plain word:
  - Anthropic: `claude`, `anthropic`, `noreply@anthropic.com`;
  - OpenAI: `openai`, `chatgpt`, `gpt-?\d`, `codex`, `noreply@openai.com`;
  - GitHub: `copilot` (also `Copilot@users.noreply.github.com`);
  - Google: `gemini`, `google-labs-jules`, `jules@google`;
  - Cursor: `cursor ?agent`, `cursoragent@cursor.com`, `@cursor.com`;
  - Aider: `aider`, `noreply@aider.chat`;
  - Devin: `devin-ai-integration`, `devin ai`, `@cognition`;
  - Windsurf/Codeium: `windsurf`, `codeium`;
  - Amazon: `amazon q`, `codewhisperer`, `kiro\.dev`, `amazon kiro`;
  - others: `tabnine`, `sourcegraph`, `sourcegraph cody`, `jetbrains junie`, `junie@jetbrains`, `jetbrains ai`, `grok`, `xai`, `mistral`, `deepseek`, `qwen`, `llama`, `replit agent`, `v0\.dev`, `bolt\.new`, `lovable`.
  - **Human first names are never a pattern on their own.** Devin, Jules, Cody, Junie and Kiro are people's names too, so those tools match only by their bot handle, email domain or vendor-qualified name.
- **Produces:** `findAiAttribution(message: string): { line: number; text: string; reason: string }[]`. It checks each line of the message body and footer (not the subject) against three rules:
  1. **attribution trailer:** the line starts with `Co-Authored-By:`, `Assisted-By:`, `Generated-By:`, `Signed-off-by:` or `AI-<anything>:`, and its value matches an `AI_TOOLS` entry;
  2. **session trailer:** the line matches `^[\w-]+-Session:` (any tool's session link);
  3. **footer phrase:** the line contains `(generated|created|made|written|built) (with|by)`, and either contains 🤖 or the rest of the line matches an `AI_TOOLS` entry.

**Known gap (documented in the module's JSDoc, not built):** commitlint sees only the message. A tool that changes the commit author name (Aider's "Name (aider)") is not caught here; that would need a separate author check.

- [ ] **Step 1: Write the tests.**
  - **`ai-attribution.test.ts`** (unit, `findAiAttribution`), with one rejection case per tool family, each a trailer line:
    - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
    - `Co-authored-by: Copilot <175728472+Copilot@users.noreply.github.com>`;
    - `Co-authored-by: Cursor Agent <cursoragent@cursor.com>`;
    - `Co-authored-by: aider (gpt-4o) <noreply@aider.chat>`;
    - `Co-authored-by: devin-ai-integration[bot] <158243242+devin-ai-integration[bot]@users.noreply.github.com>`;
    - `Co-authored-by: google-labs-jules[bot] <x@users.noreply.github.com>`;
    - `Co-authored-by: Gemini <gemini@google.com>`;
    - `Co-authored-by: Codex <noreply@openai.com>`;
    - `Assisted-by: Windsurf`;
    - `Generated-by: Amazon Q Developer`;
    - `AI-Assisted: DeepSeek`;
    - `Claude-Session: https://claude.ai/code/session_x` and `Codex-Session: abc`;
    - `🤖 Generated with [Claude Code](https://claude.com/claude-code)`, `Generated by Cursor` and `Made with Lovable`.

    These must return `[]`:
    - `Co-Authored-By: Jane Doe <jane@example.com>`;
    - `📝 docs: the changelog is generated with git-cliff` (in the body too);
    - a subject `✨ feat(api): add the gpt-5 pricing table` with a body line `Covers Claude and Gemini models.`;
    - `Signed-off-by: Jane Doe <jane@example.com>`;
    - human co-authors who share a tool's name: `Co-Authored-By: Devin Smith <devin@example.com>`, `Jules Martin <jules@example.com>`, `Cody Lee <cody@example.com>`, `Junie Park <junie@example.com>`.

    And one table test: `every AI_TOOLS entry is caught in a Co-Authored-By trailer`. For each entry, build a trailer from a sample string that the entry matches, and expect one finding.

  - **`commitlint.test.ts`** (end-to-end): pipe messages into `node_modules/.bin/commitlint --config <repo>/commitlint.config.mjs` with `execFileSync` and `input`, and check the exit code. Cases:
    - `accepts an emoji conventional commit`: `✨ feat(api): add a thing` exits 0;
    - `rejects an AI co-author and names the rule`: the Claude trailer exits non-zero, and the output names `no-ai-attribution`;
    - `rejects a session line`;
    - `rejects a robot footer`;
    - `allows a human co-author`;
    - `allows a model name in the subject`.
- [ ] **Step 2:** Run them. Expected: FAIL (no module, no rule).
- [ ] **Step 3: Implement** the module and the plugin. The rule's error message lists each offending line number and reason, never the whole message.
- [ ] **Step 4: Verify.**
  - Both test files pass. `pnpm --filter @aazucena/config type-check` and `lint` are clean.
  - A real `git commit` of this task with a clean message goes through the hook.
  - Check the repo's own history: `git log --format=%B -n 300 | node -e '…findAiAttribution…'` reports how many past commits would now be rejected. Report the count only. History is not rewritten.
- [ ] **Step 5: Commit:** `🔒 chore(commitlint): reject AI attribution from any assistant`.

### Task 4: CHANGELOG.md is generated at release time, not per commit

**Owner decision (2026-12-05).** Today `.husky/pre-commit` runs `git-cliff` before the commit exists, so each commit carries the previous commit's line. A hook can't fix this. Tested on git 2.43.0 and 2.54.1: only `pre-commit` can stage a file into the commit, and `pre-commit` can't see the message, while a file staged in `prepare-commit-msg` or `commit-msg` lands in the next commit. So the changelog moves out of the hooks and is generated when a release is cut, or on demand. The template also renders `__tests__` as bold: Prettier (lint-staged) rewrites `__tests__` as `**tests**`.

**Files:**

- Modify `.husky/pre-commit`: remove the `git-cliff` and `git add CHANGELOG.md` lines, and keep `pnpm exec lint-staged`.
- Modify `package.json`: change `version-packages` to `changeset version && pnpm changelog`. The existing `changelog` script stays `git-cliff --output CHANGELOG.md`.
- Modify `cliff.toml`: escape underscores in the commit body template so Prettier keeps them literal.
- Modify `docs/CONTEXT.md`: the `cliff.toml` line in the structure tree, and one sentence under Versioning, saying `CHANGELOG.md` is regenerated by `pnpm version-packages`, or any time with `pnpm changelog`, and not on each commit.
- Create `packages/config/src/__tests__/changelog.test.ts`. This replaces the untracked `changelog-hook.test.ts` from the blocked attempt; delete that file.

- [ ] **Step 1: Write the tests.**
  - `the pre-commit hook no longer runs git-cliff`: `.husky/pre-commit` has no `git-cliff` and no `CHANGELOG.md`, and still runs lint-staged.
  - `version-packages regenerates the changelog`: the root `version-packages` script runs `changeset version`, then `pnpm changelog`. `changelog` runs git-cliff with `--output CHANGELOG.md`.
  - `the changelog lists every commit, including the newest`: in a temp git repo with a copy of `cliff.toml`, commit `✨ feat: one`, then `🐛 fix: two`. Run the repo's own `node_modules/.bin/git-cliff` there. The output contains both "one" and "two". This pins the reason for the change: run after the fact, nothing is one commit late.
  - `__tests__ survives Prettier`: a commit `✅ test: move __tests__`. Format git-cliff's output with `prettier.format` using the repo's resolved config for a `.md` path. The result contains `__tests__` as literal text (escaped is fine), not `**tests**`.
- [ ] **Step 2:** Run them. Expected: the first, second and fourth FAIL. The third may pass already; it pins the behaviour.
- [ ] **Step 3: Implement** the four file changes above.
- [ ] **Step 4: Verify.**
  - The tests pass.
  - This task's own commit goes through the hooks without touching `CHANGELOG.md`: `git show --stat HEAD` doesn't list it.
  - `pnpm changelog` runs locally. Report how many lines of `CHANGELOG.md` it changes, from the escape and the catch-up. Commit that regenerated file as a separate commit.
- [ ] **Step 5: Commits:**
  - `🔧 chore(husky): generate the changelog at release time, not on every commit` (hooks, script, cliff.toml, test, CONTEXT.md);
  - `📝 docs(changelog): regenerate CHANGELOG.md` (the regenerated file only).

### Task 5: Deploy, bundler and Prettier config tests

**Files:** Create in `packages/config/src/__tests__/`:

- `deploy-config.test.ts`;
- `bundler-config.test.ts`;
- `prettier-config.test.ts`;
- `fixtures/prettier/input.tsx` and `fixtures/prettier/expected.tsx`.

Configs are read as data (JSON, or text with a regex). None of them is run or built.

- [ ] **Step 1: Write the tests.**
  - **`deploy-config.test.ts`:**
    - `previews stay off for the release and Renovate branches`: for portfolio, analytics and storybook, `vercel.json` `git.deploymentEnabled` has `"phase-5/next-release": false` and `"renovate/*": false`.
    - `each Storybook version has a rewrite`: every version in `apps/storybook/public/root/versions.json` has a `/storybooks/<v>/:path*` rewrite. The newest goes to `/:path*`, and each older one to an `https://` URL.
    - `security headers declared in vercel.json`: pins the exact list of header names each `vercel.json` declares today, possibly empty, with a `// FINDING:` line for each missing `Content-Security-Policy`, `X-Frame-Options` or `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy` and `Strict-Transport-Security`.
    - `the cms Railway config points at a Dockerfile that exists`: `apps/cms/railway.json`.
    - `every Dockerfile pins its base images`: each `FROM` has an explicit tag, and none is `latest`.
    - `ClickHouse uses one image tag`: the tag in `services/clickhouse/Dockerfile` equals the one in its `compose.yml`.
    - `the websocket image runs as a non-root user`: `USER node`.
  - **`bundler-config.test.ts`:**
    - `the portfolio builds with the Vercel adapter`: `astro.config.mjs` imports `@astrojs/vercel` and passes it as `adapter`.
    - `every script turbo runs has a task`: each `build`, `test`, `type-check`, `lint` and `e2e` script in a workspace `package.json` has a key in `turbo.json` `tasks`.
    - `.npmrc keeps the Vercel hoisting`: `shamefully-hoist=true` and `public-hoist-pattern[]=*babel*`.
  - **`prettier-config.test.ts`:**
    - `the root config resolves for a tsx file`: `prettier.resolveConfig` on the fixture path returns an object with the repo's plugins.
    - `formatting the fixture gives the committed output`: `prettier.format(input, { ...config, filepath })` equals `expected.tsx`. The input has unsorted Tailwind classes and double quotes.
- [ ] **Step 2: Run them.** Expected: they pass on the first run except where the repo really differs. A test that encodes a written rule may fail at first. If the rule is right and the repo has drifted, report it to the controller; don't change product files.
- [ ] **Step 3: Prove each test can fail.** Temporarily change one value in a fixture copy (or in-memory), watch the test fail, then revert. Record this in the report.
- [ ] **Step 4: Commit:** `✅ test(config): guard the deploy, bundler and Prettier configs`.

### Tasks 5b–5e: close the Task 5 findings (owner, 2026-12-05)

The owner chose to fix the four gaps Task 5 found before Task 6. These tasks change product config, by the owner's decision, so the testing-only rule doesn't apply to them. Each one updates the Task 5 test that pinned the gap: the `// FINDING:` comment goes, and the test asserts the fixed state.

### Task 5b: Security headers on the three Vercel apps

**Owner decision:** enforce a safe set of headers now, and ship the Content-Security-Policy as report-only, so it logs violations and blocks nothing. The CSP is enforced later, once the reports are clean.

**Files:**

- `apps/portfolio/vercel.json` and `apps/storybook/vercel.json`: a `headers` entry for `/(.*)`.
- `apps/analytics/src/lib/security-headers.ts`: exports `securityHeaders(): { key: string; value: string }[]`. `apps/analytics/next.config.ts` adds `{ source: '/(.*)', headers: securityHeaders() }`, and the existing `/api/:path*` CORS entry stays unchanged.
- `packages/config/src/__tests__/deploy-config.test.ts`: update it.

**Headers:**

| Header                                | Value                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `X-Content-Type-Options`              | `nosniff`                                                                                               |
| `Referrer-Policy`                     | `strict-origin-when-cross-origin`                                                                       |
| `Strict-Transport-Security`           | `max-age=63072000; includeSubDomains` (no `preload`; preload is hard to undo)                           |
| `X-Frame-Options`                     | `DENY` for analytics, `SAMEORIGIN` for portfolio and Storybook (Storybook frames its own `iframe.html`) |
| `Content-Security-Policy-Report-Only` | per app, from an inventory (below), with `frame-ancestors` matching the row above                       |

**The CSP inventory:**

- List every external origin each app loads: scripts, styles, fonts, images, `connect-src` (Sentry ingest, Vercel Analytics and Speed Insights, the Strapi API, the AI and chat endpoints), `frame-src` (YouTube, Spotify, SoundCloud and any other embeds), and workers (Three.js, PixiJS).
- Get the list from the source: `rg` for `https://`, plus the integrations in the Astro, Next and Storybook configs.
- Record it in the report as a table, one row per origin with the file that needs it.
- Start the policy from `default-src 'self'`. If inline scripts or styles are unavoidable (Astro islands, Next), allow `'unsafe-inline'` and say so in a comment. Report-only means a miss costs nothing but a console line.
- **Reporting:** where the app can read the public Sentry DSN at build time (analytics, in `securityHeaders()`), add a `report-uri` built from it. Static `vercel.json` can't read env, so the portfolio and Storybook have no `report-uri`, and their check is the browser console.

**Tests (deploy-config):**

- `every app sends the safe header set`: all four safe headers, exact values, in all three apps. Read analytics through `securityHeaders()`.
- `each app ships a report-only CSP with matching frame-ancestors`.
- `no app enforces a CSP yet`: no plain `Content-Security-Policy` header. This pins the report-only stage on purpose, so enforcing it later is a deliberate test change.
- Drop the header FINDINGs and the pinned header lists.

**Verify:**

- config tests pass;
- `pnpm --filter analytics type-check`;
- `node -e` the parsed `vercel.json` files (valid JSON).
- No builds.

**Owner step (batched runbook):**

- After the merge, run `curl -sI https://aazucena.com https://avra.aazucena.com <analytics domain>` and check the headers.
- Open each site with devtools for a few days, and collect CSP report-only lines (Sentry for analytics).
- Then enforce the CSP. The backlog entry covers this.

**Commits:**

- `🔒 feat(security): send the safe header set from portfolio, analytics and Storybook`;
- `🔒 feat(security): ship a report-only CSP for each app`;
- the test updates go with the commit they cover.

### Task 5c: Tailwind class sorting in every workspace

**Owner decision:** turn on `prettier-plugin-tailwindcss` everywhere. Today only the portfolio's own `.prettierrc` loads it.

**Files:**

- `packages/config/src/prettier/base.mjs`: add `plugins: ['prettier-plugin-tailwindcss']`, kept last in the list. Add the plugin as a dependency of `@aazucena/config`, at the version the portfolio uses, `^0.8.1`.
- **Each workspace with Tailwind classes** (ui, forms, layouts, visualizations, analytics app, storybook, and any other that `rg -l 'className=' --type tsx` finds): set `tailwindStylesheet` in its `.prettierrc.mjs` to the CSS entry that imports Tailwind v4. Check the option name and behaviour in the installed plugin's README.
- `apps/portfolio/.prettierrc`: keep `prettier-plugin-astro`, and make sure the Tailwind plugin is last and has its stylesheet.
- `packages/config/src/__tests__/prettier-config.test.ts` and its `expected.tsx`:
  - the plugin is loaded;
  - the fixture's classes come out sorted (check by eye);
  - drop the FINDING.

**Steps:**

1. Make the config change and update the test. Commit: `🎨 chore(prettier): sort Tailwind classes in every workspace`.
2. Reformat one workspace at a time with `pnpm exec prettier --write` on that workspace's source files. Run it per workspace, not `pnpm format` at the root (that has a known analytics failure). Commit each one: `🎨 style(<scope>): sort Tailwind classes`.
   - Each reformat commit may only change class order. Check with `git diff --stat`, and spot-check that no other formatting changed. If Prettier also changes something else in a workspace, report it rather than mixing it in.

**Verify:**

- each reformatted workspace's `type-check` and test suite still pass, one workspace at a time (memory limit);
- config tests pass.

### Task 5d: The CMS Railway config matches what runs

**Owner answer:** the Railway service builds from `Dockerfile`, not Nixpacks. `Dockerfile.prod` is the intended image, but it fails to build. Moving to it is a separate job.

**Files:**

- `apps/cms/railway.json`:
  - set `build.builder` to `DOCKERFILE`;
  - set `dockerfilePath` to `Dockerfile`. Check in Railway's config-as-code docs (through Ref) whether the path is relative to the service root directory, and use the form that resolves to `apps/cms/Dockerfile` when the root is `apps/cms`;
  - remove `buildCommand`, which the Dockerfile builder ignores;
  - keep the `deploy` block, healthcheck included.
- `docs/CONTEXT.md`: the CMS lockfile paragraph names `Dockerfile` as what Railway builds, and `Dockerfile.prod` as the target once it builds.
- `docs/next-release-backlog.md`: a new item, "Move the CMS Railway build to `Dockerfile.prod`". The owner reports it fails with many errors. The item says: reproduce with a local `docker build -f apps/cms/Dockerfile.prod apps/cms` (memory permitting), fix, then switch `dockerfilePath`.
- `deploy-config.test.ts`: pin `DOCKERFILE` and `Dockerfile`, check that the path exists, and drop the FINDING.

**Owner step (batched runbook, before the merge):**

- Confirm the dashboard's builder and path match `railway.json`. Config-as-code overrides the dashboard on the next deploy, so a mismatch changes the live build at the merge.

**Commit:** `🔧 chore(cms): make railway.json match the Dockerfile build Railway runs`.

### Task 5e: Lint at commit time

**Owner decision:** lint in both places: each workspace's own ESLint config on staged files, and `turbo lint` in CI. The CI half lands in Task 11.

**Files:**

- Replace the root lint-staged `eslint --fix` step with per-workspace linting. lint-staged 17 supports one config file per package directory and runs the closest config with that directory as cwd; check this in its README. So each workspace that has a `lint` script gets a small lint-staged config that runs `eslint --fix` with its own `eslint.config.*`, plus `prettier --write`.
  - The root keeps a config for files outside any workspace (root config files: Prettier only).
  - Delete the root `eslint.config.js` if nothing else uses it, or leave it with a comment saying it is intentionally empty and not used by the hook.
- `packages/config/src/__tests__/lint-staged.test.ts`:
  - `every workspace with a lint script has a lint-staged config that runs its eslint`;
  - `the root lint-staged config does not run eslint with an empty config`.

**Steps:**

1. **Baseline first.** Run `pnpm turbo lint --concurrency=1` (memory) and record the error and warning counts per workspace.
2. **Errors in test files or config files:** fix them.
3. **Errors in source files:**
   - fix them only where the fix is mechanical and behaviour-free (an unused import, a missing `alt`);
   - list the rest (for example the react-compiler errors in ui) in the report and STOP, without fixing them. The owner decides before the gate is switched on, because a pre-commit lint on a file with existing errors blocks every commit that touches it.
4. Add the per-workspace configs and the test.
5. **Prove the hook:** stage a test file with an `any` and run `pnpm exec lint-staged`. It must fail. Then unstage it and discard the change; the file is new, so it never existed in git.

**Commits:**

- `🚨 fix(<scope>): ...` for each workspace's mechanical fixes;
- `🔧 chore(lint-staged): lint staged files with each workspace's own ESLint config`.

### Task 6: ESLint config tests and the lint gaps P1 left

**Files:**

- Modify `packages/config/src/__tests__/eslint-test-rules.test.ts`.
- Create `packages/config/src/__tests__/eslint-a11y.test.ts`, with fixtures in `packages/config/src/__tests__/fixtures/eslint/a11y/`.
- Modify `packages/config/src/eslint/base.js` (ignores).
- Create `services/websocket/eslint.config.js`, and add `lint` and `lint:fix` scripts to its `package.json`.

- [ ] **Step 1: Write the tests.**
  - **`eslint-a11y.test.ts`:**
    - `the a11y preset flags an unnamed button`: a `<button><svg/></button>` fixture gives a `jsx-a11y` error.
    - `the a11y preset flags an img without alt`.
    - `a named control passes`.
  - **`eslint-test-rules.test.ts`:**
    - `nextjs.js applies testFilesConfig`: analytics uses `nextjs.js`, not `next.js`.
    - `the real portfolio, cms and config configs flag any in a test file`: load each workspace's own `eslint.config.*` with `new ESLint({ cwd: <workspace> })` and `lintText` the `any` fixture at a `src/__tests__/x.test.ts` path.
    - `test files under scripts/ are linted`: `lintText` at `packages/icons/scripts/manifest/__tests__/x.test.ts` gives `no-explicit-any`.
    - `websocket lints its tests`: `services/websocket/package.json` has a `lint` script, and its config flags `any` in `src/__tests__/x.test.ts`.
- [ ] **Step 2:** Run them. Expected: FAIL on scripts/ (ignored today) and websocket (no config).
- [ ] **Step 3: Implement.**
  - In `base.js` global ignores, keep `scripts/` ignored but un-ignore `**/scripts/**/__tests__/**`.
  - `services/websocket/eslint.config.js` spreads `baseConfig` from `@aazucena/config/eslint/base.js`.
  - Then run `pnpm --filter @aazucena/websocket-bridge lint` and fix errors in test files only. List any source-file errors as findings without fixing them, and if there are any, scope the websocket `lint` script to the files that pass, with a comment.
- [ ] **Step 4: Verify.** `pnpm --filter @aazucena/config test` passes. `pnpm --filter @aazucena/icons lint` and `pnpm --filter @aazucena/websocket-bridge lint` exit 0.
- [ ] **Step 5: Commits:**
  - `✅ test(config): cover the a11y preset and the workspace lint configs`;
  - `🚨 chore(config): lint test files under scripts/`;
  - `🚨 chore(websocket): lint the service and its tests`.

### Task 7: `.env.example` and committed-secret guards

**Files:**

- Create `apps/portfolio/src/__tests__/env-example.test.ts` and `apps/analytics/src/__tests__/env-example.test.ts`.
- Create `packages/config/src/env-usage.ts`.
- Create `packages/config/src/__tests__/no-committed-secrets.test.ts`, with fixtures under `fixtures/secrets/`.
- Add `@aazucena/config` as a devDependency of portfolio and analytics if it isn't one already.

**Interfaces:**

- **Produces:** `envVarsRead(srcDir: string): Set<string>`. It collects `import.meta.env.X`, `process.env.X` and `process.env['X']` names from `.ts`, `.tsx`, `.astro` and `.mjs` files.
- **Produces:** `envVarsDeclared(envExamplePath: string): Set<string>`.
- **Produces:** `findSecrets(files: string[], root: string): { file: string; line: number; pattern: string }[]`.

- [ ] **Step 1: Write the tests.**
  - **Each app:** `every env var the app reads is in .env.example`. The difference must be empty, apart from a commented allowlist: `NODE_ENV`, `VERCEL_*`, `CI`, `DEV`, `PROD`, `SSR`, `MODE`, `BASE_URL` and `SITE`.
  - **`no-committed-secrets.test.ts`:**
    - `the scan finds a planted secret`: on a fixture file. The real scan skips `**/__tests__/fixtures/secrets/**`.
    - `tracked config files carry no secrets`: runs `git ls-files` on `*.json`, `*.yml`, `*.yaml`, `*.mjs`, `*.toml` and `.env.example`.

    It uses the same patterns as `services/clickhouse/tests/no-committed-secrets.test.sh` (read that file; also cover `sk-`, `-----BEGIN` and URLs with `user:pass@`). Known placeholders such as `test-key` and `changeme` go on a commented allowlist.
- [ ] **Step 2:** Run them. Expected: env vars missing from an `.env.example` show up as failures. Add the missing names to `.env.example`, each with an empty value and a one-line comment. That is a doc change, not product code.
  - If the scan finds a real secret, STOP: report the file and line to the controller without printing the value.
- [ ] **Step 3: Verify.** `pnpm --filter portfolio test`, `pnpm --filter analytics test` and `pnpm --filter @aazucena/config test` pass.
- [ ] **Step 4: Commits:**
  - `✅ test(portfolio,analytics): keep .env.example in step with the code`, including the `.env.example` additions;
  - `🔒 test(config): scan committed config for secrets`.

### Task 8: CMS unit tests for the testimonial workflow, preloader rules and slug middleware

**Files:**

- Create `apps/cms/src/__tests__/helpers/strapi.ts`, shared by the domains below. It exports `makeStrapi`.
- Create tests beside each domain:
  - `apps/cms/src/api/testimonial/content-types/testimonial/__tests__/lifecycles.test.ts`;
  - `apps/cms/src/api/testimonial/utils/__tests__/queries.test.ts`;
  - `apps/cms/src/api/testimonial/controllers/__tests__/testimonial-actions.test.ts`;
  - `apps/cms/src/api/preloader/content-types/preloader/__tests__/lifecycles.test.ts`;
  - `apps/cms/src/middlewares/__tests__/slug-generator.test.ts`.
- Modify `apps/cms/vitest.config.mts` only if its include misses these paths.

**Interfaces:**

- **Produces:** `makeStrapi(overrides?: { rows?: Record<string, unknown>[]; contentTypes?: Record<string, unknown> }): { strapi: Pick<Core.Strapi, 'db' | 'documents' | 'log' | 'contentTypes'>; calls: QueryCall[] }`.
  - It's an in-memory query fake: `findOne`, `findMany`, `count`, `update` and `documents(uid).findOne` over `rows`, and it records each call.
  - `as unknown as` appears only in this helper.
  - Lifecycles use the global `strapi`: install it with `vi.stubGlobal('strapi', strapi)`.

- [ ] **Step 1: Write the tests.** Names and assertions:
  - **Testimonial lifecycles:**
    - `beforeCreate defaults approvalStatus to Pending and sets submittedAt`;
    - `beforeCreate refuses publishedAt unless Approved`;
    - `beforeUpdate refuses publishing a Pending testimonial`;
    - `rejecting unpublishes and requires a reason`;
    - `approving records approvedBy from event.state.user, else "system", and approvedAt`;
    - `Approved cannot go back to Pending`;
    - `Rejected to Approved clears rejectionReason`;
    - `beforeUpdate on a missing row does nothing`;
    - `afterUpdate logs status and publish changes`;
    - `beforeDelete warns only for Approved`.
  - **Queries:**
    - `getPendingTestimonials asks only for Pending, newest first`;
    - `getApprovalStatistics counts each state and the approval rate`, with rows 2 Pending, 3 Approved (2 published), 1 Rejected → `{ total: 6, pending: 2, approved: 3, rejected: 1, published: 2, beingEdited: 1, approvalRate: '50.00' }`;
    - `getApprovalStatistics with no rows gives zeros and '0.00'`;
    - `publishTestimonial refuses an unknown id and a non-Approved row`;
    - `rejectTestimonial unpublishes`.
  - **Controller** (mock `../utils/queries` with `vi.mock`):
    - `approve and reject need a logged-in user`: `ctx.unauthorized` is called;
    - `reject needs a non-blank reason`;
    - `approve passes the user's email, else username`;
    - `findPending returns data and meta.count`;
    - `publish turns a helper error into a 400`;
    - `approve of an unknown id`: pins today's behaviour (success with `data: null`), with `// FINDING:`;
    - `publish and unpublish have no user check`: pins today's behaviour, with `// FINDING:`. Who may call them rests on the users-permissions roles.
  - **Preloader:**
    - `min must be below max display time`;
    - `duplicate loading step ids are refused, naming the ids`;
    - `invalid themeOverrides JSON is refused`;
    - `valid data passes on create and update`.
  - **Slug middleware** (`vi.resetModules()` per test, because the module caches the discovered configs; fake timers or a flush for `setImmediate`):
    - `slugifies the target field on a successful POST`, e.g. `"Héllo, World!"` → `"hello-world"`;
    - `leaves an existing slug alone`;
    - `skips GET, error statuses, unknown uids and non-api content types`;
    - `logs and swallows a failed update`;
    - `looks the entity up by documentId using the response's data.id`: pins today's call, with `// FINDING:` if `data.id` is the numeric id rather than the documentId (check the Strapi 5 docs through Ref and say which in the report).
- [ ] **Step 2:** Run `pnpm --filter cms test`. Expected: the new tests pass against today's code, because they pin behaviour. For each, prove it can fail by temporarily breaking the rule it covers, then revert. Record this.
- [ ] **Step 3: Verify.** The cms count is 83 + the new tests. `pnpm --filter cms type-check` exits 0. `pnpm --filter cms lint` reports no new errors in test files.
- [ ] **Step 4: Commit:** `✅ test(cms): cover the testimonial workflow, preloader rules and slug middleware`.

### Task 9: CMS ↔ portfolio contract test

**Files:**

- Create `packages/api/src/__tests__/cms-contract.test.ts`. It is global: it checks every validator against `apps/cms`.
- Create `packages/api/src/__tests__/helpers/strapi-schema.ts`.
- Create `packages/api/src/__tests__/fixtures/contract/` (a renamed-field fixture).

**Interfaces:**

- **Produces:** `requiredFields(schema: z.ZodObject): string[]`, the keys whose schema rejects `undefined` (`safeParse(undefined).success === false`).
- **Produces:** `readStrapiAttributes(schemaJsonPath: string): Record<string, { type: string; component?: string; repeatable?: boolean }>`.
- **Produces:** `checkContract(zod: z.ZodObject, attrs, strapiDefaults: string[]): string[]`, a list of problems as `"<field>: missing"` or `"<field>: zod <kind> vs strapi <type>"`.

- [ ] **Step 1: Write the tests.**
  - `every content-type validator is mapped or explicitly excused`:
    - each `Strapi*Schema` exported from `packages/api/src/validators/index.ts` that maps a content type or component appears in `CONTRACT_TABLE` (`{ schema, cmsPath }`);
    - response wrappers, enums and portfolio-only shapes appear in `NOT_CMS`, with a one-line reason each;
    - an export in neither list fails.
  - `each validator's required fields exist in its CMS schema with a compatible type`, one `it.each` row per table entry. Compatible types:

    | Strapi                                                      | Zod             |
    | ----------------------------------------------------------- | --------------- |
    | `string`, `text`, `richtext`, `email`, `uid`, `enumeration` | string or enum  |
    | `blocks`                                                    | array           |
    | `customField` `global::icon`                                | string          |
    | `relation` and repeatable `component`                       | array or object |
    | `media`                                                     | the media shape |
    | `integer`, `decimal`                                        | number          |
    | `boolean`                                                   | boolean         |
    | `json`                                                      | anything        |
    | `datetime`, `date`                                          | string          |

    Strapi's own fields (`id`, `documentId`, `createdAt`, `updatedAt`, `publishedAt`, `locale`) are always present.

  - `a renamed CMS field fails the contract`: the fixture schema renames one required field; `checkContract` returns `["<field>: missing"]`.
- [ ] **Step 2:** Run `pnpm --filter @aazucena/api test`. Each real mismatch it finds is a finding. Pin it with a `KNOWN_MISMATCHES` entry, giving the reason and a `// FINDING:` line, and list it in the report. Don't edit a validator or a CMS schema.
- [ ] **Step 3: Verify.** The api count goes up from 7. `pnpm --filter @aazucena/api type-check` exits 0.
- [ ] **Step 4: Commit:** `✅ test(api): check the portfolio validators against the CMS schemas`.

### Task 10: intel-engine tests for architect, auditor, fiscal and navigator

All four are imported by `app/core/brain.py`, so they are live code.

**Files:** Create in `services/intel-engine/tests/`:

- `test_architect.py`;
- `test_auditor.py`;
- `test_fiscal.py`;
- `test_navigator.py`.

They use the existing `conftest.py`, with no network and no database.

- [ ] **Step 1: Write the tests.**
  - **Each service:**
    - `is_relevant` is true for each of its keywords (case-insensitive), and false for an unrelated query such as `"what music do you like"`;
    - `discover_knowledge` returns a string that starts with its `[KNOWLEDGE_SOURCE]` header (navigator: its `PIPELINE:` lines or the fallback text).
  - **Architect:** the output lists the apps and the deployment line.
    - `# FINDING:` its manifest says Astro 5 and Next.js 15, while the repo is Astro 7 and Next.js 16.
  - **Auditor:** use `tmp_path` and monkeypatch `DOCS_PATH` and `SRC_PATH`.
    - The tree respects `max_depth`.
    - It shows at most 5 files per folder, plus "… (N more files)".
    - A missing path gives "Path … not found."
    - `# FINDING:` it lists the container's own source tree to the brain, so file names reach the model's context.
  - **Fiscal:** monkeypatch `app.services.fiscal.ch_core.get_analytics_client` to return a fake client.
    - Rows give the formatted spend, tokens and savings, e.g. row `(0.5, 1200000, 11.5)` → contains `$0.5000`, `1,200,000` and `$11.5000`.
    - No rows gives the "No fiscal telemetry" text.
    - A client exception gives "Error fetching fiscal data: …" and doesn't raise.
    - `# FINDING:` the savings line compares against GPT-4o and "local execution", which predates the gateway setup.
  - **Navigator:**
    - a "telemetry" query returns the telemetry path;
    - a query that matches no pipeline returns the fallback text.
    - `# FINDING:` the `ai_inference` path still lists `ollama` (dropped) and `github-actions` (the repo uses CircleCI).
- [ ] **Step 2:** Run `cd services/intel-engine && pytest -q tests/test_architect.py tests/test_auditor.py tests/test_fiscal.py tests/test_navigator.py`. Use the existing environment (`services/intel-engine/.venv` if it already exists; never modify or recreate it). Expected: PASS. Prove one case per file can fail by temporarily editing the expected value.
- [ ] **Step 3: Verify.** `pytest -q` for the whole service passes. The DB tests skip without `TEST_DATABASE_URL`, as today.
- [ ] **Step 4: Commit:** `✅ test(intel-engine): cover the architect, auditor, fiscal and navigator services`.

### Task 11: `test_unit` on every push

**Files:**

- Modify `.circleci/config.yml`.
- Modify `docs/phase-5-testing.md` (the CI layout "Today" paragraph).
- Create `packages/config/src/__tests__/circleci-config.test.ts`.

- [ ] **Step 1: Write the tests.** Parse the YAML with the `yaml` package if it's already in the lockfile. Otherwise read the file as text and use anchored regexes, and say which in the report.
  - `test_unit runs every suite except Storybook`: the job command is `pnpm turbo test --filter='!@aazucena/storybook'` and it requires `setup`.
  - `unit_tests runs on every non-main, non-Renovate push`: workflow `unit_tests` has a `when` that excludes `main`, `run_renovate` and `^renovate/.*$`, and it holds `setup` → `test_unit`.
  - `main runs test_unit once`: `quality_gate` lists `test_unit` and no longer lists `test_packages`, and the `test_packages` job is gone.
  - `the Renovate pipeline is unchanged`: the `renovate` and `icon_updates` workflows equal their current definitions.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Edit the config.**
  - Add the `test_unit` job on `node-large-executor`.
  - `test_unit` also runs `pnpm turbo lint` after the tests (owner, 2026-12-05: lint in CI as well as at commit time; Task 5e makes the repo lint-clean first). Add a config-test case for it.
  - Add the `unit_tests` workflow.
  - Swap `test_packages` for `test_unit` in `quality_gate`, with `requires: [ setup ]`.
  - Update the spec's "Today" paragraph to say what now runs on every push and what is main-only. Include that `clickhouse_migrations` is main-only until Task 12.
- [ ] **Step 4: Verify.**
  - Run `docker run --rm -v "$PWD":/repo -w /repo cimg/base:current circleci config validate .circleci/config.yml`. If the CLI isn't in that image, use the `circleci/circleci-cli` image. Expected: "Config file at .circleci/config.yml is valid."
  - The config tests pass.
  - `pnpm turbo test --filter='!@aazucena/storybook'` is green locally; record the per-workspace counts.
- [ ] **Step 5: Commit:** `👷 ci(circleci): run every unit test suite on every push`.

### Task 12: Service suites on every push, skipped when their service didn't change

**Files:**

- Create `scripts/ci/service-changed.sh`.
- Create `packages/config/src/__tests__/service-changed.test.ts`.
- Modify `.circleci/config.yml`, `packages/config/src/__tests__/circleci-config.test.ts` and `docs/phase-5-testing.md`.

**Interfaces:**

- **Produces:** `scripts/ci/service-changed.sh <base-ref> <path>...`. It exits 0 when any path differs between `<base-ref>...HEAD`, or when `<base-ref>` can't be resolved (fail open: run the tests). It exits 1 when nothing changed. It prints one line saying which.

- [ ] **Step 1: Write the tests.** Each builds a temp repo with a `main` branch and a feature commit, then runs the script with `execFileSync`.
  - `reports changed when a listed path changed`.
  - `reports unchanged when only other paths changed`.
  - `reports changed when a shared file outside the service changed`: e.g. `apps/analytics/src/lib/service-ids.ts` for intel-bridge.
  - `fails open when the base ref is missing`.
- [ ] **Step 2:** Run them. Expected: FAIL (no script).
- [ ] **Step 3: Implement the script and wire the jobs.** Add `intel_bridge_tests`, `intel_engine_tests` and `clickhouse_migrations` to `unit_tests`.
  - On non-main branches each job first runs `git fetch https://github.com/aazucena/aazucena_apps.git main`, then `bash scripts/ci/service-changed.sh FETCH_HEAD <paths> || circleci-agent step halt`. On `main` that step is skipped.
  - Each job's path list:
    - intel-bridge: `services/intel-bridge`, `apps/analytics/src/lib/service-ids.ts`, plus any other file its reporter guard reads (read `services/intel-bridge/tests/` and list them);
    - intel-engine: `services/intel-engine`;
    - clickhouse: `services/clickhouse`.
  - Add config-test cases: each service job in `unit_tests` starts with the skip step and lists its own folder, and the `quality_gate` copies don't skip.
  - Update the spec's "Today" paragraph.
- [ ] **Step 4: Verify.** The tests pass and `circleci config validate` passes (same command as Task 11).
- [ ] **Step 5: Commits:**
  - `✅ test(ci): pin when a service suite runs`, with the script and its test;
  - `👷 ci(circleci): run the service tests on every push when the service changed`.

### Task 13: Container health smoke checks on main

**Files:**

- Create `scripts/ci/service-health-smoke.sh`.
- Modify `.circleci/config.yml`, `packages/config/src/__tests__/circleci-config.test.ts` and `docs/phase-5-testing.md`.

**Interfaces:**

- **Produces:** `scripts/ci/service-health-smoke.sh <websocket|intel-bridge|intel-engine>`.
  - It builds the service image with the Dockerfile and build context Railway uses:

    | Service      | Context                 | Dockerfile                         | Port |
    | ------------ | ----------------------- | ---------------------------------- | ---- |
    | websocket    | repo root               | `services/websocket/Dockerfile`    | 3001 |
    | intel-bridge | `services/intel-bridge` | its `Dockerfile`                   | 3001 |
    | intel-engine | repo root               | `services/intel-engine/Dockerfile` | 3003 |

  - It runs the container detached, with placeholder secrets only:
    - websocket: `WS_TOKEN_SECRET`, `WS_INTERNAL_SECRET`, `PORT`;
    - intel-bridge: `BRIDGE_ENV=development`;
    - intel-engine: `ENGINE_ENV=development` and a closed-port `DATABASE_URL`. If `/health` needs a database, start `pgvector/pgvector:0.8.1-pg16` on a throwaway network and record that as a ruling in the report.
  - It polls `GET /health` for up to 60 s and expects 200 with a JSON body.
  - It sends `docker stop -t 10` and checks the container exits within 10 s (websocket's own budget is 9 s).
  - It prints `docker logs` on any failure and removes containers and networks in a `trap`.

- [ ] **Step 1:** Write the script. Run it locally for each service: `bash scripts/ci/service-health-smoke.sh websocket` and the other two. Expected: three passes. Record the build and boot times.
- [ ] **Step 2: Prove it fails.** Run websocket without `WS_TOKEN_SECRET`. Expected: non-zero exit within 60 s, logs printed, no container left behind (`docker ps -a --filter name=smoke-` is empty).
- [ ] **Step 3: Wire the job.** Add the job `service_health_smoke` on the `ubuntu-2404:current` machine executor, with a `checkout` step and one step per service, to `quality_gate` only.
  - Add a config-test case: the job is in `quality_gate` and not in `unit_tests`.
  - Update the spec CI layout.
- [ ] **Step 4: Verify.** `circleci config validate` and the config tests pass.
- [ ] **Step 5: Commit:** `👷 ci(circleci): boot each service container and check /health on main`.

### P2 verification

- **All suites:** `pnpm turbo test --filter='!@aazucena/storybook'` is green. Each workspace's count is at least its P1 number, and the report lists the new totals.
- **Python:** `pytest -q` passes in intel-bridge and intel-engine.
- **Type-check:** `pnpm turbo type-check` exits 0, apart from failures that predate P2 (the ui react-compiler lint errors are lint, not type-check).
- **CI config:** `circleci config validate` passes. A dry read of the workflow `when` logic shows:
  - a feature-branch push runs `unit_tests`, with the three service jobs halting when their service didn't change;
  - main runs `quality_gate` with `test_unit`, the service suites and `service_health_smoke`;
  - the Renovate pipeline runs only `renovate`.
- **Findings:** every `FINDING:` comment added in P2 is collected in the final report for the owner (`rg -n "FINDING:"`).
- **Not verified locally:** a real CircleCI run. The owner's next push is the check.
