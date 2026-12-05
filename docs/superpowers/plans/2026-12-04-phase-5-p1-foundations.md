# Phase 5 · P1 Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax. **Owner rule: stop after each task, report, and wait for the go.**
> On approval, save this P1 section as `docs/superpowers/plans/2026-12-04-phase-5-p1-foundations.md`. P2–P5 are written later, one at a time, from the approved spec:
>
> - **P2:** CI and the existing suites (unit tests on every push, services, CMS, config tests).
> - **P3:** AI tests.
> - **P4:** Playwright (fixtures, smoke, spec groups, Storybook shared constants, E2E in CI, Argos).
> - **P5:** coverage, status refresh and backlog.

**Goal:** a current Phase 5 spec, one unit-test layout (`__tests__/`) enforced by a guard, and test code held to the same TypeScript rules as the app code.

**Architecture:**

- **Task 1** rewrites `docs/phase-5-testing.md` from the design below; it becomes the spec for P1–P5.
- **Tasks 2–5** move every Vitest file into `__tests__/` folders, with a guard test written first.
- **Tasks 6–7** make every test file type-checked and strict, lint tests against `any` and bare ts comments, and add type tests.

**Tech Stack:** Vitest 5, TypeScript 5 (strict), ESLint flat config in `@aazucena/config`, pnpm and turbo.

**Spec:** `docs/phase-5-testing.md` (rewritten in Task 1). Source: the approved Phase 5 design (owner sessions 2026-12-04), kept in the run workspace as `design-source.md` until Task 1 turns it into the spec.

## Global Constraints

- **Commits:** local only, one concern each, emoji first, subject under 100 characters. No AI attribution. Stage with explicit `git add <path>`, and never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`. Never push.
- **Tests:** no network. Use `git mv` for every move so history follows.
- **Builds:** no Astro, Next or Storybook builds locally. Type-check instead.
- **Layout:**
  - unit tests go in `<dir>/__tests__/<name>.test.ts(x)`;
  - support files go in `__tests__/fixtures/` and `__tests__/helpers/`;
  - a shared Vitest setup file goes in `<src>/__tests__/setup.ts` (hooks already does this);
  - `__mocks__/` is only for `vi.mock` module mocks;
  - Playwright specs go in `apps/<app>/e2e/` (from P4).
- **Out of the layout:** Python `tests/`, `*.stories.tsx`, `apps/*/e2e/`, and `services/clickhouse/tests/*.test.sh`.
- **Test counts:** each workspace's count after the move equals its baseline exactly.
- **Placement (owner, 2026-12-05):** a test of one domain or element goes in a `__tests__/` beside that code (`tokens/chart.ts` → `tokens/__tests__/chart.test.ts`). A global test, one that scans or checks a whole package or the repo rather than one module, goes in that package's `src/__tests__/`. The layout guard checks only that a test is inside some `__tests__/` folder; placement is enforced by docs and review.

## Review Focus

1. **Guard tests that scan source files by relative path** (design-system token, a11y, chart and font guards; icons manifest tests) must still scan the same files after moving. A guard that silently scans nothing passes with 0 checks. Task 3 pins this by checking that each moved guard reports a non-zero scanned-file count.
2. **A Vitest `include` that no longer matches** makes a workspace run 0 tests and pass. The count check after every move catches it.
3. **Moving websocket tests into `src/`** would make `tsc` build output emit test files to `dist/`. Task 5 excludes `src/**/__tests__/**` from the build tsconfig and type-checks the tests through `tsconfig.test.json`.
4. **Tests excluded from type-checking:** cms excludes `**/*.test.*` from its tsconfig. Task 6's coverage guard proves every test file is in some type-checked program.
5. **Fixtures and helpers named `*.test.ts`:** the guard must not count `__tests__/fixtures/*.ts` as tests, and no fixture may carry a `.test.` suffix.

---

### Task 1: Rewrite the Phase 5 doc (the spec)

**Files:** Modify `docs/phase-5-testing.md` (replace it), `docs/phase-4-developer-experience.md` (the smoke-test lines that point to Phase 5), and `docs/next-release-backlog.md` (point the "10 Playwright smoke tests" item at the new doc).

- [ ] **Step 1:** Write the doc, about 150–250 lines, from this file's design.
  - **Goal and scope.**
  - **Workspaces and what each tests:** the real numbers from Part 1, including services and Storybook.
  - **Test file layout:** the Global Constraints layout above.
  - **TypeScript rules for tests:** from step 1c.
  - **CI layout:**
    - every push: unit tests, plus service suites when the service changed;
    - main only: E2E, container health checks, Storybook, Python.
  - **Who tests what:** the Storybook-or-Playwright table from step 3d.
  - **The test kinds:** AI (all three kinds, plus "When ML lands"), CMS (unit and contract), config tests, and the Playwright spec groups and fixtures (summary only; details in P4).
  - **Coverage:** measure only for now.
  - **What's left for later:** an integration-test strategy, coverage gates, the testimonial permissions test, CMS admin E2E.
  - **The P1–P5 plan list.**
  - Plain style per `docs/anti-ai-writing-style.md`. Rin is called "Rin", never a pronoun.
- [ ] **Step 2: Check.** Run `rg -n "useSectionTransition|useToolbarState|useModalManager|SectionWrapper|SectionHeading|Chromatic|cimg/node:20|test:unit|test:integration|Priority Status: Low" docs/phase-5-testing.md`. Expected: no matches. Every relative link in the doc resolves (`rg -o "\]\(\./[^)]+\)"` and check that each path exists).
- [ ] **Step 3: Commit:** `📝 docs(phase-5): rewrite the testing plan against the current repo` (the three files).

### Task 2: Layout guard (written first, red)

**Files:**

- Create `packages/config/src/__tests__/test-layout.test.ts`.
- Move `packages/config/src/sentry/*.test.ts` into `packages/config/src/sentry/__tests__/`, so the package that owns the guard follows it from the start.

**Interfaces:** Produces `findMisplacedTests(root: string): string[]`, exported from `packages/config/src/test-layout.ts`. It returns repo-relative paths of `*.test.ts(x)` and `*.test-d.ts` files under `apps/`, `packages/` and `services/` whose path has no `__tests__/` segment. It ignores `node_modules`, `dist`, `.venv`, `.next`, `.astro`, `storybook-static`, `apps/*/e2e/**`, `*.stories.tsx`, `*.py` and `services/clickhouse/tests/**`.

- [ ] **Step 1: Write the tests.**
  - `findMisplacedTests flags a test outside __tests__`;
  - `findMisplacedTests accepts tests inside __tests__`;
  - `findMisplacedTests ignores fixtures, stories, e2e, python and shell tests`.

  All three use a temp-dir tree. Add a fourth, `the repo has no misplaced unit tests`, which calls it on the real repo root and expects `[]`.

- [ ] **Step 2:** Run `pnpm --filter @aazucena/config test`. Expected:
  - the three unit cases FAIL first (no module yet);
  - after Step 3, they PASS and the repo case FAILS, listing the roughly 60 misplaced files. Record that list in the report.
- [ ] **Step 3:** Implement `findMisplacedTests` with `node:fs` (a recursive walk, no glob dependency).
- [ ] **Step 4:** Mark the repo case `it.fails`, with a comment saying Task 5 flips it back.
- [ ] **Step 5: Commit:** `✅ test(config): add the unit test layout guard`.

### Task 2b: Folder and file structure guard (owner addition, 2026-12-04)

**Files:**

- Create `packages/config/src/structure.ts`, with `findStructureViolations(root: string): Violation[]`, where `Violation = { path: string; rule: string }`. Reuse the Task 2 walk (`listTestFiles`'s directory walker, generalised to `walkFiles(root, ignore)`).
- Create `packages/config/src/__tests__/structure.test.ts`.
- Modify `docs/phase-5-testing.md` (a "Structure rules" section) and `docs/CONTEXT.md` (File Naming: add the shadcn rule).

**Rules,** each with a name the test reports. The allowlist is a commented constant in `structure.ts`, and every entry gives a reason.

| Rule                   | Check                                                                                                                                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shadcn-kebab`         | A `.tsx` file directly inside a folder that a `components.json` maps as `aliases.ui` (today `packages/ui/src/components/ui` and `apps/analytics/src/components/ui`) is kebab-case (`/^[a-z0-9]+(-[a-z0-9]+)*\.tsx$/`). Read the alias from each `components.json`; don't hard-code the folders. |
| `ui-export-name`       | Each such file exports a component whose name is the file name in PascalCase (`date-picker.tsx` → `DatePicker`; `datepicker.tsx` → `Datepicker`). Check with a regex on `export (function\|const) <Name>` or `export { <Name>`.                                                                 |
| `app-component-pascal` | Other React component files (`.tsx`, excluding tests, stories, `index.tsx` and Next's `page`, `layout`, `loading`, `error`, `not-found` and `route` files) under `apps/portfolio/src/components` and `apps/analytics/src/components` are PascalCase.                                            |
| `portfolio-ui-flat`    | `apps/portfolio/src/components/ui` has no `X/X.tsx` folder.                                                                                                                                                                                                                                     |
| `portfolio-depth`      | No folder under `apps/portfolio/src/components` is more than 2 levels deep.                                                                                                                                                                                                                     |
| `hook-name`            | Hook files in `packages/hooks/src/**` (excluding `index.ts` and `__tests__`) start with `use` in camelCase.                                                                                                                                                                                     |

**Allowlist:** `packages/ui/src/components/preloader/**` (an app-specific preloader, excluded from the Avra registry, due for its own cleanup).

- [ ] **Step 1: Write the tests,** using temp-dir trees:
  - `flags a PascalCase file in a shadcn ui folder`;
  - `flags an export name that does not match the file`;
  - `flags a lowercase app component`;
  - `flags an X/X.tsx folder in portfolio ui`;
  - `flags nesting deeper than two levels`;
  - `flags a hook file without the use prefix`;
  - `honours the allowlist`.

  Then add `the repo follows the structure rules`, which calls it on the repo root and expects `[]`.

- [ ] **Step 2:** Run `pnpm --filter @aazucena/config test`. Expected: the unit cases FAIL first (no module). After Step 3 everything PASSES, including the repo case: today only the allowlisted preloader breaks a rule. Record every violation the first run reports.
- [ ] **Step 3:** Implement `findStructureViolations`.
- [ ] **Step 4:** Add the rules to the Phase 5 doc. In CONTEXT.md's File Naming section, add one line on the shadcn kebab-case rule and point to the guard.
- [ ] **Step 5: Commits:**
  - `✅ test(config): guard the folder and file naming conventions`;
  - `📝 docs: write down the structure rules`.

### Task 3: Move the package tests

**Files:** `git mv` each `<dir>/<name>.test.ts` → `<dir>/__tests__/<name>.test.ts` in `packages/design-system`, `packages/api`, `packages/forms` and `packages/visualizations`.

For `packages/icons`:

| From                                                                      | To                               |
| ------------------------------------------------------------------------- | -------------------------------- |
| `tests/manifest.test.ts`, `tests/diff.test.ts`, `tests/changeset.test.ts` | `scripts/manifest/__tests__/`    |
| `tests/registry.test.ts`                                                  | `src/__tests__/`                 |
| `tests/pins.test.ts`                                                      | `__tests__/` at the package root |

Then update `packages/icons/vitest.config.ts` and its `tsconfig.json` include to match.

- [ ] **Step 1: Baseline.** For each of the five packages, run `pnpm --filter <pkg> test` and record "Tests N passed".
- [ ] **Step 2: Move the files.** Fix relative imports, and fix every path built from `import.meta.dirname`, `__dirname` or `new URL(…, import.meta.url)`. For each design-system guard that scans files, check it still finds the same file count, by temporarily logging or asserting `files.length > 0`. Add a permanent `expect(files.length).toBeGreaterThan(0)` wherever a guard lacks one (Review Focus 1).
- [ ] **Step 3:** For each package, run `pnpm --filter <pkg> test`, then `pnpm --filter <pkg> type-check`. Expected: the count equals the baseline exactly, and type-check exits 0.
- [ ] **Step 4: Commits,** one per package: `🚚 refactor(<scope>): move unit tests into __tests__`.

### Task 3b: Global tests go to `src/__tests__/` (owner rule, 2026-12-05)

**Files:**

- **To `packages/design-system/src/__tests__/`:** `git mv` the repo-scanning guards from `packages/design-system/src/utils/__tests__/` (`ui-token-usage`, `analytics-token-usage`, `portfolio-token-usage`, `portfolio-fonts`, `visualizations-color`, `ui-dependencies`, `ui-reduced-motion`).
- **Classify `z-index`, `type-scale` and `structure-css`:** move each beside the single module it tests, or into `src/__tests__/` if it checks across modules or packages.
- **Icons:** `git mv packages/icons/__tests__/pins.test.ts packages/icons/src/__tests__/`, and update the icons vitest and tsconfig includes.
- **Docs:** state the placement rule in `docs/phase-5-testing.md` ("Test file layout") and in `docs/CONTEXT.md`.

- [ ] **Step 1: Baselines.** design-system 188, icons 33.
- [ ] **Step 2: Move the files.** Fix relative paths, since each move changes folder depth, and keep the non-empty pins.
- [ ] **Step 3: Check.** Counts equal the baselines; `type-check` exits 0 for both packages; the config layout guard still lists 42.
- [ ] **Step 4: Commits:**
  - `🚚 refactor(design-system): keep repo-wide guards in src/__tests__`;
  - `🚚 refactor(icons): keep the pins guard in src/__tests__`;
  - `📝 docs: state where domain and global tests go`.

### Task 4: Move the app tests

**Files:** the same move in `apps/analytics`, using the placement rule (domain tests beside their code, global guards in `src/__tests__/`), in, `apps/portfolio` and `apps/cms`.

- The cms config includes `scripts/**/*.test.ts`, so `scripts/migrate-icons.test.ts` goes to `scripts/__tests__/`. Keep cms's `include` working for `src/**/__tests__/**` and `scripts/__tests__/**`.
- Portfolio type-checks with `astro check`, which already covers all files.

- [ ] **Step 1:** Baseline counts: analytics 57, portfolio 89, cms 83. Re-run to confirm.
- [ ] **Step 2:** Move the files and fix imports and path helpers.
- [ ] **Step 3:** Each app's `test` count equals its baseline. `pnpm --filter analytics type-check`, `pnpm --filter portfolio type-check` and `pnpm --filter cms type-check` all exit 0.
- [ ] **Step 4: Commits,** one per app.

### Task 5: Move the websocket tests and flip the guard

**Files:**

- `git mv services/websocket/test/*.test.ts services/websocket/src/__tests__/`.
- Create `services/websocket/tsconfig.test.json`, which extends `./tsconfig.json`, sets `noEmit: true` and `rootDir: "."`, and includes `src/**/*`.
- Modify `services/websocket/tsconfig.json` to exclude `src/**/__tests__/**`, so `tsc` builds never emit tests.
- Modify `services/websocket/vitest.config.ts` to include `src/**/__tests__/**/*.test.ts`.
- Modify `services/websocket/package.json` to add `"type-check": "tsc --noEmit && tsc -p tsconfig.test.json"`.
- Modify `packages/config/src/__tests__/test-layout.test.ts` to turn the `it.fails` back into `it`.

- [ ] **Step 1:** Baseline: run `pnpm --filter @aazucena/websocket-bridge test` and record the count.
- [ ] **Step 2:** Move the files and make the edits above.
- [ ] **Step 3:** The websocket count equals its baseline. `pnpm --filter @aazucena/websocket-bridge type-check` exits 0. `pnpm --filter @aazucena/websocket-bridge build && ls dist | grep -c test` prints 0. `pnpm --filter @aazucena/config test` passes, including the repo case.
- [ ] **Step 4: Commits:** `🚚 refactor(websocket): move unit tests into src/__tests__`, then `✅ test(config): enforce the __tests__ layout`.

### Task 6: Every test file is type-checked and strict

**Files:**

- Create `packages/config/src/tsconfig-coverage.ts` with `untypedTestFiles(workspaceDir: string, configs: string[]): string[]`.
  - It uses `ts.getParsedCommandLineOfConfigFile` and returns the test files (from the same walk as the Task 2 guard) that appear in none of the given configs' `fileNames`.
  - It also exports `isStrict(configPath: string): boolean`.
- Create `packages/config/src/__tests__/tsconfig-coverage.test.ts`.
- Create `apps/cms/tsconfig.test.json` (extends `./tsconfig.json`, drops the `**/*.test.*` and `scripts/` excludes, sets `noEmit`). Modify cms `type-check` to `tsc --noEmit && tsc -p tsconfig.test.json`.

**The workspace table** lives in the test, listing each workspace and the configs its `type-check` script runs:

| Workspace                                                                                         | Configs                                            |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| analytics, cms, portfolio, api, config, design-system, forms, hooks, icons, utils, visualizations | `tsconfig.json`, plus `tsconfig.test.json` for cms |
| websocket                                                                                         | `tsconfig.json` and `tsconfig.test.json`           |
| portfolio                                                                                         | `astro check` covers its `tsconfig.json`           |

- [ ] **Step 1: Write the tests.**
  - `every test file is in a type-checked program`: for each table row, `untypedTestFiles` returns `[]`.
  - `every tsconfig is strict`: `isStrict` is true for every listed config.
- [ ] **Step 2:** Run it. Expected: FAIL, listing the cms test files (excluded today).
- [ ] **Step 3:** Add the cms `tsconfig.test.json` and update its script. Fix the type errors in the newly checked cms tests, test-side only. This covers the deferred `validate.test.ts` and `picker.test.ts`.
- [ ] **Step 4:** Run `pnpm --filter @aazucena/config test && pnpm --filter cms type-check`. Expected: PASS, exit 0.
- [ ] **Step 5: Commits:**
  - `🏷️ chore(cms): type-check the test files`;
  - `✅ test(config): require type-checked, strict tests in every workspace`.

### Task 7: Lint rules and type tests

**Files:**

- Modify `packages/config/src/eslint/base.js`: add a block for files `**/__tests__/**/*.{ts,tsx}`, `**/e2e/**/*.ts` and `apps/storybook/stories/**/*.tsx`, with:
  - `@typescript-eslint/no-explicit-any: error`;
  - `@typescript-eslint/ban-ts-comment: ['error', { 'ts-expect-error': 'allow-with-description', 'ts-ignore': true }]`.
- Create `packages/config/src/__tests__/fixtures/eslint/any.ts` (it uses `any`).
- Create `packages/config/src/__tests__/eslint-test-rules.test.ts`, which lints that fixture under a `__tests__` path with `ESLint` and expects one `no-explicit-any` error.
- Create `packages/icons/src/__tests__/registry.test-d.ts`:
  - `getIconComponent` returns `IconComponent`;
  - `IconEntry['source']` equals `'mynaui' | 'custom' | 'simple-icons'`.
- Create `packages/api/src/__tests__/web-link.test-d.ts`: `WebLink['icon']` equals `string | null`.
- In both vitest configs, set `typecheck: { enabled: true, include: ['**/__tests__/**/*.test-d.ts'] }`.

- [ ] **Step 1:** Write `eslint-test-rules.test.ts` and run it. Expected: FAIL (the rule is not yet configured).
- [ ] **Step 2:** Add the `base.js` block and re-run. Expected: PASS. Then run `pnpm turbo lint` and fix any new `any` or ts-comment errors in test files. Record the count fixed.
- [ ] **Step 3:** Write both `.test-d.ts` files. Prove each can fail by temporarily changing one asserted type and watching `pnpm --filter @aazucena/icons test` and `pnpm --filter @aazucena/api test` fail. Revert, then confirm both pass.
- [ ] **Step 4: Commits:**
  - `🚨 chore(config): lint test files for any and ts comments`;
  - `🏷️ test(icons,api): add type tests for the public types`.

### P1 verification

- `pnpm turbo test --filter='!@aazucena/storybook'`: every workspace count equals its Task 3–5 baseline, and the layout and tsconfig guards pass.
- `pnpm turbo type-check` and `pnpm turbo lint` exit 0.
- `rg --files -g '*.test.ts' -g '*.test.tsx' apps packages services | rg -v '/__tests__/|/e2e/|node_modules'` prints nothing.

---
