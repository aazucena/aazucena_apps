# Strapi Update and Icon Field Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade Strapi to 5.65, drop unused plugins, and replace `strapi-plugin-icons-field` with an app-level `global::icon` field whose picker is generated from `packages/icons`, so the CMS and the portfolio always offer and draw the same icons.

**Architecture:** A script in `packages/icons` runs the real `getIconComponent` over every offered name and commits `apps/cms/src/icon-field/icon-manifest.json`. The CMS imports that JSON, serves it on an admin-only route to a picker, and validates saves against it in a document middleware. A one-time script migrates stored SVGs and navigation names to resolver names. Renovate, run from CircleCI, bumps the icon packages and regenerates the manifest in one pull request, gated by five guards.

**Tech Stack:** Strapi 5.65 (React 18 admin, `@strapi/design-system`), TypeScript, Vitest 5, React 19 server rendering (`react-dom/server`) in `packages/icons`, CircleCI, Renovate (self-hosted CLI).

**Spec:** `docs/features/strapi-update-and-icon-field.md`

## Global Constraints

- Strapi `@strapi/*` packages at exactly `5.65.0` in `apps/cms/package.json`; React 18 stays in the standalone CMS.
- Icon pins, exact: `@mynaui/icons-react` `0.4.12` and `@icons-pack/react-simple-icons` `13.16.0` wherever declared; `@mynaui/icons` `0.4.12` as a **devDependency of `packages/icons` only**. `apps/cms` drops `@mynaui/icons`.
- Field id `global::icon`, Strapi type **`text`** (never `string`). Stored value: a bare resolver name (`Heart`, `HeartSolid`, `Kofi`); no SVG, no prefix.
- Manifest path `apps/cms/src/icon-field/icon-manifest.json`, shape `{ version: { mynaui: string, simpleIcons: string }, icons: IconEntry[] }`, committed, never hand-edited. The CMS loads it with `import` (`resolveJsonModule`), not `fs`.
- Route `GET /icon-field/icons`, admin-authenticated only.
- Save rule: accept a value in the manifest, or a value equal to the one already stored; reject any other new value.
- Picker states: unknown stored name shows "unknown icon" plus the raw name; stored SVG shows "legacy icon, please re-pick"; never blank.
- **CMS has two lockfiles.** After any `apps/cms` dependency change: `pnpm install` at the root, then `cd apps/cms && pnpm install --ignore-workspace --lockfile-only`. Mirror root security overrides into `apps/cms/package.json` `pnpm.overrides`.
- No production deploy, data migration or Renovate token setup by an agent; those are owner runbook steps.
- Commits: one concern per commit, explicit `git add <path>`, subject starts with its emoji, under 100 characters, no AI attribution trailers or bylines. Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`. Commit locally; never push.
- No Astro, Next or Storybook builds locally (machine limit). Strapi builds run in the CMS container (`apps/cms/compose.yml`).
- Tests never call the network; the Renovate job is not run by tests.

## Review Focus

1. An icon inside a repeatable component or a dynamic zone is validated on save like a top-level one (Task 5, `validates icons nested in components and dynamic zones`).
2. A legacy SVG entry saved unchanged, including a publisher scheduled publish, still saves; changing it to an unknown name is refused (Task 5, `accepts an unchanged legacy value`).
3. The migration rewrites draft and published rows and every locale alike (Task 7, `plans every row regardless of publish state`).
4. The picker shows an error with a retry when the route fails, never an empty grid that looks like "no icons" (Task 6, `pickerView returns error state on failed load` plus the browser check).
5. A name that moves from mynaui to a custom drawing counts as redrawn, not removed, so it doesn't block auto-merge (Task 4, `shadowed name counts as redrawn`).

## File map

| Path                                                                                    | Responsibility                                                           |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `packages/icons/src/registry.ts`, `src/names.ts`                                        | exports `ICON_ALIAS_NAMES` and `kebabToPascal` (new); resolver unchanged |
| `packages/icons/scripts/manifest/build.ts`                                              | `buildManifest()`: names, render, tags, grouping                         |
| `packages/icons/scripts/manifest/diff.ts`                                               | `diffManifests(base, head)`                                              |
| `packages/icons/scripts/generate-manifest.ts`, `manifest-diff.ts`, `write-changeset.ts` | CLIs                                                                     |
| `packages/icons/tests/*.test.ts`                                                        | guards 1, 2, 3, 5                                                        |
| `apps/cms/src/icon-field/icon-manifest.json`, `brand-manifest.json`                     | generated lists (main; SimpleIcons brands, Task 5b)                      |
| `apps/cms/src/icon-field/shared/{types,manifest,legacy,validate}.ts`                    | pure logic shared by server, admin and migration                         |
| `apps/cms/src/icon-field/server/{register,routes,middleware}.ts`                        | field, route, save check                                                 |
| `apps/cms/src/admin/icon-field/{IconInput.tsx,picker.ts,register.ts}`                   | picker (under `src/admin/`, outside the server build)                    |
| `apps/cms/scripts/migrate-icons.js`                                                     | dry run, write, check (guard 4)                                          |
| `renovate.json`, `.circleci/renovate-config.js`, `.circleci/config.yml`                 | update automation                                                        |
| `apps/cms/README.md`                                                                    | owner runbook                                                            |

---

### Task 1: Remove the unused CMS plugins

Configuration-only change: no unit test can watch it fail, so the gate is a container build plus an admin smoke check.

**Files:**

- Modify: `apps/cms/package.json`, `apps/cms/config/plugins.ts`, `apps/cms/plugins.sh`, `apps/cms/src/admin/vite.config.ts`, `apps/cms/pnpm-lock.yaml`, `pnpm-lock.yaml`

**Interfaces:**

- Produces: a CMS whose `config/plugins.ts` names only installed plugins.

- [ ] **Step 1: Confirm nothing uses them.** Run `grep -rhoE '"customField": "[^"]*"|"plugin::[a-z-]+\.[a-z-]+"' apps/cms/src | sort -u`. Expected: no reference to any package removed in step 2.
- [ ] **Step 2: Remove the 14 unused plugins and GraphQL** from `dependencies`: `strapi-plugin-combobox`, `strapi-liquid-templates`, `strapi-plugin-multiselect-field`, `strapi-plugin-multi-select`, `strapi-code-editor-custom-field`, `monaco-editor`, `strapi-country-select`, `strapi-location-picker`, `@sensinum/strapi-table-field`, `strapi-plugin-tagsinput`, `strapi-plugin-timezone-select`, `@sklinet/strapi-plugin-video-field`, `strapi-advanced-uuid`, `@_sh/strapi-plugin-ckeditor`, `@strapi/plugin-cloud`, `@strapi/plugin-graphql`; devDependency `vite-plugin-monaco-editor`. Drop the overrides that only served them: `ckeditor5@<48.5.1`, `@ckeditor/ckeditor5-engine@<48.5.1`, `@apollo/server@<5.5.0` (keep any the root lockfile still needs; check with `pnpm why` at the root).
- [ ] **Step 3: Remove their config blocks** in `config/plugins.ts`: `combobox`, `liquid-templates`, `multiselect-field`, `multi-select`, `strapi-code-editor-custom-field`, `strapi-country-select`, `strapi-location-picker`, `table-field`, `tagsinput`, `timezone-select`, `video-field`, `strapi-advanced-uuid`, `graphql`, `seo`, `cloud`; and the navigation block's `gql` key. Remove the same packages (and `@strapi/plugin-seo`) from `plugins.sh`. `vite.config.ts` returns `config` unchanged (no monaco plugin).
- [ ] **Step 4: Update both lockfiles** (Global Constraints).
- [ ] **Step 5: Build and smoke-test in the container.** Run `docker compose -f apps/cms/compose.yml up --build -d`, wait for `/_health` 204. Expected: build log has no missing-plugin error; admin login page loads; `curl -s localhost:1337/graphql` is 404.
- [ ] **Step 6: Audit.** `cd apps/cms && pnpm audit --prod | tail -5`. Expected: the `@graphql-tools/utils` advisory is gone (record before/after counts in the commit body).
- [ ] **Step 7: Commit** `🔥 chore(cms): remove fourteen unused plugins and graphql`

### Task 2: Upgrade Strapi to 5.65.0

**Files:**

- Modify: `apps/cms/package.json`, both lockfiles, files the upgrade tool's codemods touch

- [ ] **Step 1: Dry run.** `cd apps/cms && pnpm dlx @strapi/upgrade@5.65.0 minor --dry`. Read the codemod list.
- [ ] **Step 2: Apply**, then set every `@strapi/*` dependency (strapi, color-picker, documentation, sentry, users-permissions, provider-upload-cloudinary) to exactly `5.65.0`. Update both lockfiles.
- [ ] **Step 3: Design-system override.** Remove the `@strapi/design-system` `2.2.0` override and use the version Strapi 5.65 declares. If the container build or the admin fails with it, restore the override at that declared version and record a ruling.
- [ ] **Step 4: Container check** as Task 1 step 5, plus: open Content Manager, one entry of `api::service.service`, the navigation page, the publisher and config-sync pages. Expected: each loads with no console error (use the repo Playwright script pattern from `scratchpad/live/check.cjs`).
- [ ] **Step 5: Type-check.** `pnpm --filter cms type-check`. Expected: exit 0.
- [ ] **Step 6: Commit** `⬆️ chore(cms): upgrade strapi to 5.65.0` (codemod edits in the same commit, override change in its own `🔧` commit).

### Task 3: Generate the icon manifest from `packages/icons`

**Files:**

- Modify: `packages/icons/package.json` (pins, devDeps `@mynaui/icons` `0.4.12`, `react-dom`, `vitest` `^5.1.0`, `tsx` at the root's version; scripts `"test": "vitest run"`, `"manifest": "tsx scripts/generate-manifest.ts"`), `apps/portfolio/package.json` (exact `@mynaui/icons-react` `0.4.12`), `packages/icons/src/registry.ts`, `.prettierignore` (manifest path), `pnpm-lock.yaml`
- Create: `packages/icons/src/names.ts`, `packages/icons/scripts/manifest/types.ts`, `packages/icons/scripts/manifest/build.ts`, `packages/icons/scripts/generate-manifest.ts`, `packages/icons/tests/manifest.test.ts`, `packages/icons/tests/pins.test.ts`, `apps/cms/src/icon-field/icon-manifest.json`, `.changeset/<name>.md` (`@aazucena/icons` patch)

**Interfaces:**

- Produces (types.ts):
  `type IconEntry = { name: string; group: string; source: 'mynaui' | 'custom'; style: 'regular' | 'solid'; tags: string[]; svg: string }`
  `type IconManifest = { version: { mynaui: string; simpleIcons: string }; icons: IconEntry[] }`
- Produces: `export const ICON_ALIAS_NAMES: readonly string[]` from `registry.ts`; `buildManifest(): IconManifest` (icons sorted by `name`); `kebabToPascal(kebab: string): string` in `src/names.ts` (Task 8's resolver uses it too).

Rules `buildManifest` follows: offered names = every `meta.json` key as `kebabToPascal(key)` and `kebabToPascal(key) + 'Solid'`, plus every component export of `src/custom/index.ts`, plus `ICON_ALIAS_NAMES`, deduplicated. `svg` = `renderToStaticMarkup(createElement(getIconComponent(name)))`. `source` = `'mynaui'` when `getIconComponent(name)` is the `@mynaui/icons-react` export of that name, else `'custom'`. `group` = the name without a trailing `Solid` when that base name is also offered, else the name; `style` follows. `tags` = the `meta.json` tags for the kebab key when one exists, else the name split into lowercase words (`ClickHouse` → `['click', 'house']`). `version` = the installed versions of `@mynaui/icons-react` and `@icons-pack/react-simple-icons`.

- [ ] **Step 1: Write the failing tests** in `tests/manifest.test.ts`:
  - `committed manifest is fresh` (guard 1): `expect(JSON.parse(readFileSync(CMS_MANIFEST))).toEqual(buildManifest())`
  - `every mynaui name is an icons-react export`: for each entry with `source === 'mynaui'`, the name is a key of `@mynaui/icons-react`
  - `every preview is what the site draws` (guard 3): for each entry, `entry.svg === renderToStaticMarkup(createElement(getIconComponent(entry.name)))` and `isValidIconName(entry.name)`; no entry other than `Code` renders the fallback's markup
  - `shadowed names show the custom drawing`: entries `Bug`, `Download`, `Image`, `Twitter` have `source: 'custom'`
  - `pairs styles into one group`: `Heart` and `HeartSolid` share `group: 'Heart'` with styles `regular` and `solid`
  - `custom icons get name words as tags`: `ClickHouse` has tags `['click', 'house']`
  - `counts`: mynaui-sourced plus custom entries ≥ 2,620 and every `meta.json` key appears

  In `tests/pins.test.ts` (guard 2): `@mynaui/icons-react`, `@mynaui/icons`, `@icons-pack/react-simple-icons` are exact versions (`/^\d+\.\d+\.\d+$/`) in `packages/icons/package.json` and `apps/portfolio/package.json` where declared; the two mynaui versions are equal; `apps/cms/package.json` has no `@mynaui/icons`.

- [ ] **Step 2: Run** `pnpm --filter @aazucena/icons test`. Expected: FAIL (`buildManifest` not defined; pins not exact).
- [ ] **Step 3: Implement** `types.ts`, `kebabToPascal` in `src/names.ts`, `buildManifest` in `build.ts`, export `ICON_ALIAS_NAMES = Object.keys(ALIASES)` from `registry.ts`, and set the pins. `generate-manifest.ts` writes the manifest to `apps/cms/src/icon-field/icon-manifest.json` with one icon entry per line (stable diffs); add that path to the root `.prettierignore` and `apps/cms/.prettierignore` so lint-staged doesn't reflow it.
- [ ] **Step 4: Generate and re-run** `pnpm --filter @aazucena/icons manifest && pnpm --filter @aazucena/icons test`. Expected: PASS. Also `pnpm --filter @aazucena/icons type-check` and `pnpm --filter portfolio type-check` exit 0.
- [ ] **Step 5: Commit** in three commits: `📌 chore(icons): pin the icon packages exactly`, `✨ feat(icons): generate the cms icon manifest from the resolver`, `🍱 chore(cms): add the generated icon manifest`.

### Task 4: Diff manifests (guard 5)

**Files:**

- Create: `packages/icons/scripts/manifest/diff.ts`, `packages/icons/scripts/manifest-diff.ts`, `packages/icons/tests/diff.test.ts`
- Modify: `packages/icons/package.json` (script `"manifest:diff": "tsx scripts/manifest-diff.ts"`)

**Interfaces:**

- Consumes: `IconManifest` (Task 3).
- Produces: `diffManifests(base: IconManifest, head: IconManifest): { added: string[]; removed: string[]; redrawn: string[] }` (each sorted); CLI `manifest-diff.ts <base.json> [head.json]` (head defaults to the CMS manifest) prints the three lists and exits 1 when `removed` is non-empty.

- [ ] **Step 1: Write the failing tests:** `added and removed by name`; `shadowed name counts as redrawn` (same name, `source` mynaui → custom, different svg ⇒ in `redrawn`, not `removed`); `identical manifests diff empty`; `cli exits 1 on a removed name` (spawn with two fixture files).
- [ ] **Step 2: Run** `pnpm --filter @aazucena/icons test -- diff`. Expected: FAIL.
- [ ] **Step 3: Implement** `diffManifests` (redrawn = same name with a different `svg` or `source`) and the CLI.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `✨ feat(icons): diff icon manifests and fail on removed names`

### Task 5: The `global::icon` field, its route and the save check

**Files:**

- Modify: `apps/cms/package.json` (devDep `vitest` `^5.1.0`, script `"test": "vitest run"`; remove `@mynaui/icons`), `apps/cms/src/index.ts`, both lockfiles
- Create: `apps/cms/vitest.config.ts` (include `src/**/*.test.ts`, `scripts/**/*.test.ts`), `apps/cms/src/icon-field/shared/types.ts` (copy of Task 3's types, with a comment naming the source), `shared/manifest.ts`, `shared/validate.ts`, `shared/validate.test.ts`, `apps/cms/src/icon-field/server/{register.ts,routes.ts,middleware.ts}`
- Delete: `apps/cms/icons.sh`

**Interfaces:**

- Consumes: `icon-manifest.json` (Task 3).
- Produces:
  - `manifest.ts`: `getManifest(): IconManifest` (from `import manifest from '../icon-manifest.json'`), `iconNames: ReadonlySet<string>`
  - `validate.ts`: `type SchemaLookup = (uid: string) => { attributes: Record<string, any> } | undefined`
    `isAcceptedIconValue(next: unknown, previous: unknown, names: ReadonlySet<string>): boolean`
    `buildIconPopulate(uid: string, getSchema: SchemaLookup): Record<string, unknown> | undefined` (populate only the components and dynamic zones that transitively contain a `global::icon` attribute; `undefined` when the type has none)
    `findIconViolations(next: unknown, previous: unknown, uid: string, getSchema: SchemaLookup, names: ReadonlySet<string>): string[]` (attribute paths such as `links[2].icon`; repeatable items match their previous item by `id`, dynamic-zone items by `__component` and `id`; items without an `id` have no previous value)
  - Server: `registerIconField(strapi)`, `registerIconRoutes(strapi)`, `registerIconMiddleware(strapi)`, called from `register()` in `src/index.ts`.

- [ ] **Step 1: Write the failing tests** in `validate.test.ts` (inline schema fixtures for a type with a top-level icon, a repeatable component with an icon, and a dynamic zone with an icon component):
  - `accepts a manifest name`, `accepts null and empty string`
  - `rejects an unknown new name` (`isAcceptedIconValue('NotAnIcon', null, names) === false`)
  - `accepts an unchanged legacy value` (an `<svg …>` string and a `{ name, family }` object, each equal to `previous`)
  - `rejects a changed legacy value` (`previous` SVG A, `next` SVG B)
  - `validates icons nested in components and dynamic zones` (`findIconViolations` returns `['links[1].icon', 'blocks[0].icon']` for bad nested values)
  - `buildIconPopulate returns undefined for a type without icons` and the nested populate shape for the fixture
- [ ] **Step 2: Run** `pnpm --filter cms test`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `shared/`** to pass.
- [ ] **Step 4: Implement the server pieces.**
  - `registerIconField`: `strapi.customFields.register({ name: 'icon', type: 'text' })` (registered from the app, so its uid is `global::icon`).
  - `registerIconRoutes`: one admin route returning `getManifest()`, registered through `strapi.server.routes({ type: 'admin', routes: [...] })` with `config.policies: ['admin::isAuthenticatedAdmin']`. If Strapi mounts it under a prefix (for example `/admin/icon-field/icons`), keep that and record it as a ruling; the admin client calls whatever path is mounted.
  - `registerIconMiddleware`: `strapi.documents.use()`. On `create` and `update` only, for types where `buildIconPopulate` is defined: load the previous draft (`findOne` with that populate) on update, run `findIconViolations`, and throw `errors.ValidationError` from `@strapi/utils` naming the paths. Every other action passes straight to `next()`.
- [ ] **Step 5: Run** `pnpm --filter cms test && pnpm --filter cms type-check`. Expected: PASS, exit 0.
- [ ] **Step 6: Container check.** Build (Task 1 step 5). `curl -s -o /dev/null -w '%{http_code}' <route>` without a token: `401`. With an admin JWT (`POST /admin/login`): `200` and `icons.length` equals the manifest's count. Saving an entry through the Content Manager API with a bad icon value returns 400 naming the path.
- [ ] **Step 7: Commit** in three commits: `✅ test(cms): add vitest`, `✨ feat(cms): register the icon field, its route and the save check`, `🔥 chore(cms): drop @mynaui/icons and icons.sh` (with both lockfiles).

### Task 5b: Brand icons (SimpleIcons) in a second list (owner, 2026-12-04)

Added during the build: the owner asked for SimpleIcons in the picker and chose a separate, lazily loaded brand list over one combined 7.4 MB file.

**Files:**

- Modify: `packages/icons/scripts/manifest/types.ts` and `apps/cms/src/icon-field/shared/types.ts` (`source: 'mynaui' | 'custom' | 'simple-icons'`), `packages/icons/scripts/manifest/build.ts`, `packages/icons/scripts/generate-manifest.ts` (writes both files), `packages/icons/tests/manifest.test.ts`, `apps/cms/src/icon-field/shared/manifest.ts`, `apps/cms/src/icon-field/server/routes.ts`, `apps/cms/config/middlewares.ts`, both `.prettierignore` files, the `@aazucena/icons` changeset
- Create: `apps/cms/src/icon-field/brand-manifest.json`

**Interfaces:**

- Produces: `buildBrandManifest(): IconManifest` (entries sorted by `name`); `BRAND_MANIFEST` path `apps/cms/src/icon-field/brand-manifest.json`; in the CMS `getBrandManifest(): IconManifest` and `iconNames` = names from both files; route `GET /icon-field/icons/brands` (same admin policy as `/icon-field/icons`).

Rules `buildBrandManifest` follows: every export of `@icons-pack/react-simple-icons` whose name matches `/^Si[A-Z0-9]/`, is a component, and doesn't end in `Hex`; keep only names where `getIconComponent(name)` is that SimpleIcons export (so the resolver draws it). `source: 'simple-icons'`, `style: 'regular'`, `group` = name, `tags` = the name without `Si` split into lowercase words, `svg` = the resolver render, `version` as in `buildManifest`. No name may appear in both files.

- [ ] **Step 1: Write the failing tests** in `tests/manifest.test.ts`: `committed brand manifest is fresh` (guard 1); `every brand preview is what the site draws` (guard 3, over the committed brand file); `brand names don't overlap the main list`; `SiGithub is a brand with tags ['github']`; `brand count ≥ 3,000`.
- [ ] **Step 2: Run** `pnpm --filter @aazucena/icons test`. Expected: FAIL.
- [ ] **Step 3: Implement** the type change, `buildBrandManifest`, and the generator writing both files (one entry per line). Add the brand path to both `.prettierignore` files.
- [ ] **Step 4: Generate and re-run** the tests and `pnpm --filter @aazucena/icons type-check`. Expected: PASS.
- [ ] **Step 5: CMS side, test first.** In `shared/validate.test.ts` (or a new `shared/manifest.test.ts`): `iconNames includes a brand name` (`SiGithub`) and `isAcceptedIconValue accepts a brand name`. Then `manifest.ts` imports the brand JSON too, the route file adds `GET /icon-field/icons/brands`, and `config/middlewares.ts` adds `strapi::compression` (Strapi's built-in). Run `pnpm --filter cms test && pnpm --filter cms type-check`.
- [ ] **Step 6: Container check.** Rebuild. `/icon-field/icons/brands`: 401 without a token, 200 with an admin JWT and `icons.length` equal to the brand file's count; with `Accept-Encoding: gzip` the response has `Content-Encoding: gzip` (record the compressed size of both routes).
- [ ] **Step 7: Commit** in three commits: `✨ feat(icons): generate a brand icon list from simple-icons`, `🍱 chore(cms): add the generated brand icon list`, `✨ feat(cms): serve brand icons, accept them on save and compress responses`.

### Task 6: The admin picker

Admin code lives under `src/admin/` because the CMS server `tsconfig.json` excludes that folder; JSX elsewhere would enter the server build.

**Files:**

- Create: `apps/cms/src/admin/icon-field/picker.ts`, `picker.test.ts`, `IconInput.tsx`, `register.ts`
- Modify: `apps/cms/src/admin/app.tsx` (merge in `head.favicon` from `app.ts`, call the field registration in `register(app)`)
- Delete: `apps/cms/src/admin/app.ts` (duplicate of `app.tsx`; ruling: keep one entry file)

**Interfaces:**

- Consumes: `IconEntry` (from `src/icon-field/shared/types.ts`), the route from Task 5.
- Produces (`picker.ts`):
  - `type IconTile = { group: string; source: 'mynaui' | 'custom' | 'simple-icons'; tags: string[]; regular?: IconEntry; solid?: IconEntry }` (a tile may have only `solid`)
  - `groupIcons(icons: IconEntry[]): IconTile[]`
  - `filterTiles(tiles: IconTile[], q: { query: string; source: 'all' | 'mynaui' | 'custom' | 'simple-icons' }): IconTile[]` (case-insensitive substring over the group name, its words and the tags)
  - `describeStoredValue(value: unknown, names: ReadonlySet<string>): { kind: 'empty' } | { kind: 'known'; name: string } | { kind: 'unknown'; raw: string } | { kind: 'legacy' }`
  - `pickerView(load: { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; icons: IconEntry[] }): 'loading' | 'error' | 'grid'`
  - `nameFor(tile: IconTile, style: 'regular' | 'solid'): string` (the solid name when asked and available, else the regular one)

- [ ] **Step 1: Write the failing tests:** `groups Heart and HeartSolid into one tile`; `search matches tags` (`love` finds `Heart`); `search matches name words` (`click house` finds `ClickHouse`); `source filter keeps custom only`; `describes an svg string as legacy`, `an unknown name as unknown with the raw value`, `a manifest name as known`; `pickerView returns error state on failed load`; `nameFor falls back to regular when there is no solid`.
- [ ] **Step 2: Run** `pnpm --filter cms test -- picker`. Expected: FAIL.
- [ ] **Step 3: Implement `picker.ts`.**
- [ ] **Step 4: Implement `IconInput.tsx`** with `@strapi/design-system` (`Field`, `TextInput` for search, `SegmentedControl` or `Tabs` for style and source) and Strapi's `useFetchClient` for the route. The main list is fetched once per admin session (a module-level promise); the brand list (`/icon-field/icons/brands`, Task 5b) is fetched the same way, but only when the Brands filter is chosen or a search runs under All. Either fetch failing shows an error panel with a Retry button. The source filter reads All, Mynaui, Custom, Brands. The grid is a `listbox`: arrow keys move, Enter selects, Escape closes; tiles render the entry's `svg` with an accessible name equal to the icon name. The current value shows on top with its state from `describeStoredValue` ("unknown icon: <raw>", "legacy icon, please re-pick"). The style switch sets `nameFor(tile, style)`; `onChange({ target: { name, value, type: 'text' } })`.
- [ ] **Step 5: Register** in `register.ts`: `app.customFields.register({ name: 'icon', type: 'text', intlLabel, intlDescription, icon, components: { Input: async () => import('./IconInput') } })`.
- [ ] **Step 6: Run** `pnpm --filter cms test`. Expected: PASS.
- [ ] **Step 7: Browser check** (container plus the repo Playwright script pattern). No attribute uses the field until Task 7 switches the schemas, so this check runs at the end of Task 7 (its step 7); Task 6 is complete on its unit tests. Check: search "love", pick Heart, switch to Solid, save: the stored value is `HeartSolid`; pick `Kofi`, save; an entry holding an SVG shows the legacy warning; block the route in Playwright: the error panel and Retry show, not an empty grid; keyboard-only selection works.
- [ ] **Step 8: Commit** `✨ feat(cms): add the icon picker to the admin`

### Task 7: Migrate stored icons and switch the schemas

**Files:**

- Create: `apps/cms/src/icon-field/shared/legacy.ts`, `shared/legacy.test.ts`, `apps/cms/scripts/migrate-icons.js`, `apps/cms/src/icon-field/schemas.test.ts`
- Modify: the 15 schema files using `plugin::icons-field.icon` (list: `grep -rln 'icons-field.icon' apps/cms/src`), `apps/cms/package.json` (remove `strapi-plugin-icons-field`), `apps/cms/config/plugins.ts` (remove `icons-field`), `apps/cms/plugins.sh`, both lockfiles, `apps/cms/types/generated/*` (regenerated in the container)

**Interfaces:**

- Consumes: `getManifest`, `iconNames` (Task 5), `kebabToPascal` semantics from Task 3 (re-implemented in `legacy.ts`; a test pins `clock-circle` → `ClockCircle`, `a-arrow-down` → `AArrowDown`).
- Produces:
  - `pathKey(svg: string): string` (the `d` attribute values of every `path`, in order, joined with `|`; other markup ignored)
  - `buildLegacyIndex(manifest: IconManifest): Map<string, string>` (pathKey → name)
  - `matchLegacyValue(value: unknown, index: Map<string, string>, names: ReadonlySet<string>): { kind: 'empty' } | { kind: 'name'; name: string } | { kind: 'unmatched' }` — order: null or `''` → empty; a string in `names` → itself; an `<svg` string → index lookup; a `{ name }` object → `name`, then `kebabToPascal(name)`, with `Solid` appended when `family` is `solid`; a kebab-case string → `kebabToPascal`; otherwise unmatched.
  - `planMigration(rows: { id: number; value: unknown }[], index, names): { updates: { id: number; name: string }[]; unmatched: { id: number; preview: string }[]; unchanged: number }`

- [ ] **Step 1: Write the failing tests** (`legacy.test.ts`, fixtures: one mynaui regular SVG, one solid, one custom, one unknown, taken from the committed manifest): `matches a regular svg`; `matches a solid svg to its Solid name`; `matches a custom svg`; `leaves an unknown svg unmatched`; `maps a name/family object`; `maps navigation kebab names`; `keeps a stored manifest name unchanged`; `plans every row regardless of publish state` (two rows with the same value, one with `publishedAt` set, both in `updates`). And `schemas.test.ts`: `no schema uses plugin::icons-field.icon`; `every icon attribute is customField global::icon of type customField`.
- [ ] **Step 2: Run** `pnpm --filter cms test`. Expected: FAIL.
- [ ] **Step 3: Implement `legacy.ts`.**
- [ ] **Step 4: Implement `scripts/migrate-icons.js`** (CommonJS; runs inside the built container, requiring `../dist/src/icon-field/shared/*.js`). Boots Strapi with `compileStrapi()` and `createStrapi(appContext).load()`. Targets: every content type and component whose schema has an icon attribute (either custom field id), plus the navigation items' `additionalFields.icon` (verify the navigation plugin's item uid and column in the installed version). Reads and writes rows with `strapi.db.query(uid)`, so drafts, published rows and every locale are covered. Modes: `--dry-run` (default: prints per uid and field the matched, unmatched and unchanged counts and writes `icon-migration-report.json` with the unmatched list), `--write` (applies `updates` in one transaction per uid), `--check` (guard 4: exits 1 when any stored value is not in `iconNames`, which covers both lists). Stored SVGs whose names are now custom drawings (the shadowed names) won't match and land in the unmatched report for the owner to re-pick; record this as a ruling.
- [ ] **Step 5: Switch the schemas and remove the old plugin.** Replace `"customField": "plugin::icons-field.icon"` with `"customField": "global::icon"` in the 15 files (keep `"type": "customField"` and every other key). Remove `strapi-plugin-icons-field` from `package.json`, `config/plugins.ts`, `plugins.sh`; update both lockfiles. Change the navigation `icon` additional field's description to `Icon name from the icon list (e.g. "Briefcase", "ClockCircle")` and its placeholder to `Briefcase`.
- [ ] **Step 6: Run** `pnpm --filter cms test && pnpm --filter cms type-check`. Expected: PASS.
- [ ] **Step 7: Container check on a copy of the local data.** Back up the local database (`pg_dump`), build, then `node scripts/migrate-icons.js` (dry run). Expected: counts printed, report written. Then `--write`, then `--check`. Expected: exit 0, or exit 1 listing only the reported unmatched entries. Regenerate `types/generated` through the running container. Then run Task 6 step 7's browser check.
- [ ] **Step 8: Commit** in four commits: `✨ feat(cms): match legacy icon values to manifest names`, `✨ feat(cms): add the icon migration script with dry run and check`, `♻️ refactor(cms): switch icon attributes to the global icon field`, `🔥 chore(cms): remove strapi-plugin-icons-field`.

### Task 8: The portfolio reads bare names

The resolver's inline-SVG branch and `IconRenderer`'s SVG path stay (they keep unmigrated values rendering until the migration report is empty).

**Files:**

- Modify: `packages/icons/src/registry.ts` (`getNavigationIcon`), `packages/icons/tests/registry.test.ts` (create), `packages/api/src/transformers/web-link.ts`, `packages/api/src/validators/web-link.ts`, `packages/api/src/transformers/web-link.test.ts` (create), `apps/portfolio/src/components/ui/RelatedLinks.tsx`, `apps/portfolio/src/components/ui/Navbar.tsx`
- Delete: `apps/portfolio/src/lib/utils/icons.ts` (and its re-export, if `lib/utils/index.ts` has one)

**Interfaces:**

- Produces: `getNavigationIcon(iconName?: string): ElementType | null` tries the name, then `kebabToPascal(name)` (so `briefcase` and `Briefcase` both work before and after the migration); returns `null` for the fallback. `WebLink.icon` becomes `string | null`.

- [ ] **Step 1: Write the failing tests:** `navigation icon resolves kebab and Pascal names` (`briefcase`, `clock-circle`, `Briefcase` → non-null), `navigation icon returns null for an unknown name`; `transformWebLink keeps a bare name` (`icon: 'Heart'` → `'Heart'`), `transformWebLink reads a legacy name object` (`{ name: 'heart', family: 'regular' }` → `'heart'`), `transformWebLink keeps a legacy svg string`.
- [ ] **Step 2: Run** `pnpm --filter @aazucena/icons test && pnpm --filter @aazucena/api test`. Expected: FAIL.
- [ ] **Step 3: Implement.** `getNavigationIcon` as above, using `kebabToPascal` from `src/names.ts` (Task 3). `transformWebLink`: string stays as-is; object yields `name`; validator `icon: z.string().nullable()`. `RelatedLinks` calls `getIconComponent(link.icon)` when `link.icon` is set, else `ExternalLink`. `Navbar` imports `getNavigationIcon` from `@aazucena/icons`.
- [ ] **Step 4: Run** the tests, then `pnpm --filter @aazucena/icons type-check`, `pnpm --filter @aazucena/api type-check`, `pnpm --filter portfolio type-check`. Expected: PASS, exit 0.
- [ ] **Step 5: Browser check** with the portfolio dev server against the migrated local CMS (Task 7): the navbar, a project page with related links, the services and skills sections show their icons and no fallback `Code` icon where an icon was chosen.
- [ ] **Step 6: Commit** in three commits: `♻️ refactor(icons): resolve navigation icons through the shared resolver`, `♻️ refactor(api): read web link icons as bare names`, `🔥 chore(portfolio): drop the local navigation icon map`; plus a changeset for `@aazucena/icons` and `@aazucena/api` (patch).

### Task 9: Renovate for the icon packages, run from CircleCI

Configuration only; the gate is config validation plus a local dry run with no token.

**Files:**

- Create: `renovate.json`, `.circleci/renovate-config.js`, `packages/icons/scripts/write-changeset.ts`
- Modify: `.circleci/config.yml`, `packages/icons/package.json` (script `"changeset:icons": "tsx scripts/write-changeset.ts"`)

**Interfaces:**

- Consumes: `manifest`, `manifest:diff` scripts (Tasks 3–4), the `test` script of `packages/icons`.
- Produces: branches `renovate/icon-packages`; CircleCI job names `icons_guard`, `renovate`.

- [ ] **Step 1: `renovate.json`.** `extends: []`; `enabledManagers: ["npm"]`; `baseBranches: ["main"]`; `packageRules`: first `{ matchPackageNames: ["*"], enabled: false }`, then `{ matchPackageNames: ["@mynaui/icons", "@mynaui/icons-react", "@icons-pack/react-simple-icons"], enabled: true, groupName: "icon packages", rangeStrategy: "pin", automerge: true, platformAutomerge: true }`; `postUpgradeTasks: { commands: ["pnpm install --no-frozen-lockfile", "pnpm --filter @aazucena/icons manifest", "pnpm --filter @aazucena/icons changeset:icons"], fileFilters: ["pnpm-lock.yaml", "apps/cms/src/icon-field/icon-manifest.json", "apps/cms/src/icon-field/brand-manifest.json", ".changeset/*.md"], executionMode: "branch" }`.
- [ ] **Step 2: `.circleci/renovate-config.js`** (self-hosted config): `platform: 'github'`, `repositories: ['aazucena/aazucena_apps']`, `onboarding: false`, `requireConfig: 'required'`, `allowedCommands` with exact-match patterns for the three commands above. The token comes from `RENOVATE_TOKEN` in the environment, never the file.
- [ ] **Step 3: `write-changeset.ts`** writes `.changeset/icon-packages-<mynaui>-<simpleIcons>.md` with frontmatter `'@aazucena/icons': patch` and the summary `Update icon packages (mynaui <v>, simple-icons <v>)`, reading versions from the regenerated manifest. Test `writes one changeset named by the versions` in `packages/icons/tests/changeset.test.ts` (temp dir), written and run red first.
- [ ] **Step 4: CircleCI.**
  - Pipeline parameter `run_renovate: { type: boolean, default: false }`.
  - Workflow `renovate` when `run_renovate` is true: job `renovate` on `node-executor`, `checkout`, install pnpm as `setup` does, then `npx --yes renovate@<pinned>` with `RENOVATE_CONFIG_FILE=.circleci/renovate-config.js`. Pin the newest `renovate` 45.x that is at least 7 days old at build time (`npm view renovate time`), recorded in the commit body.
  - Workflow `icon_updates` when the branch matches `^renovate/.*$`: jobs `setup`, then `icons_guard` running `pnpm --filter @aazucena/icons test`, `pnpm --filter @aazucena/icons type-check`, `pnpm --filter portfolio type-check`, then `git fetch origin main && git show origin/main:apps/cms/src/icon-field/icon-manifest.json > /tmp/base-manifest.json && pnpm --filter @aazucena/icons manifest:diff /tmp/base-manifest.json`, and the same for `brand-manifest.json` (base from `origin/main`, head passed as an absolute path).
  - `quality_gate` stays main-only.
- [ ] **Step 5: Validate.** `circleci config validate` (or `npx @circleci/circleci-config-sdk` validation if the CLI isn't installed; record which). `npx --yes renovate@<pinned> --platform=local --dry-run=full` from the repo root with no token. Expected: the config parses, and only the icon group appears in the plan.
- [ ] **Step 6: Commit** in three commits: `🔧 ci(renovate): group and pin the icon packages`, `✨ feat(icons): write the icon package changeset`, `👷 ci(circleci): run renovate on a schedule and guard icon branches`.

### Task 10: Docs and the owner runbook

**Files:**

- Modify: `apps/cms/README.md`, `docs/CONTEXT.md`, `docs/next-release-backlog.md`, `docs/features/strapi-update-and-icon-field.md` (status line), `packages/icons/README.md`

- [ ] **Step 1: `apps/cms/README.md`** gets a section "The icon field" (what is stored, where the list comes from, `pnpm --filter @aazucena/icons manifest` after editing a custom icon) and an **owner runbook** split like the other services' runbooks:
  - **Before the merge:** back up the production database (`pg_dump` from Railway); add `RENOVATE_TOKEN` (fine-grained token: contents, pull requests and workflows on this repo) to CircleCI project settings; create the scheduled pipeline (weekly, parameter `run_renovate: true`).
  - **The merge** (shared with the batched runbook).
  - **After the merge:** in the CMS container on Railway, `node scripts/migrate-icons.js` (dry run), read `icon-migration-report.json`, then `--write`, then `--check`; re-pick each unmatched entry in the admin; re-run `--check` until it exits 0. Then require `icons_guard` in `main`'s branch protection and allow auto-merge. A Renovate pull request that fails `icons_guard` only because names were removed is reviewed and merged by hand.
- [ ] **Step 2: `docs/CONTEXT.md`**: one paragraph under Critical Build Patterns, "Icons have one source": `packages/icons` generates `icon-manifest.json` and `brand-manifest.json` for the CMS; the CMS stores names in `global::icon` (type `text`); five guards; Renovate group; never hand-edit the manifest. Remove the `icons.sh` mention if any.
- [ ] **Step 3: Backlog**: tick the design-system override item if Task 2 dropped it; add "remove the resolver's inline-SVG branch when `migrate-icons.js --check` exits 0 in production"; add the uploads phase as a future item linking the design.
- [ ] **Step 4: Status line** of the design doc: built, date, plan path, runbook pending.
- [ ] **Step 5: Commit** `📝 docs(cms): document the icon field and its owner runbook` (CONTEXT and backlog as their own `📝` commits).
