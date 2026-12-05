# Strapi update, plugin cleanup and our own icon field (design)

Date: 2026-11-27, revised 2026-12-04. Branch: `phase-5/next-release`. Status: brainstormed with the owner; owner agreed with every recommendation below. Revised 2026-12-04 (owner): `packages/icons` is the single source of the picker's icon list, SimpleIcons joins the grouped update, the field is registered in the app and stored as `text`, and SVG uploads are a later phase. Revised again 2026-12-04 (owner, during the build): SimpleIcons brands join the picker through a separate brand list. Plan: `docs/superpowers/plans/2026-12-04-strapi-update-and-icon-field.md`. Built 2026-12-04; the owner runbook is written (`apps/cms/README.md`) and the production run is pending.

**Relation to earlier plans:** this is step 1 of [Strapi Plugin Icons Field v2.0](./strapi-plugin-icons-field/README.md) (owner decision, 2026-11-27); that plan's later phases stay future work.

## Intent

Bring the CMS up to date for the next release and make it smaller and safer. The owner's specific worry: the icon set the CMS offers and the one the portfolio draws can drift apart with nobody noticing. When an icon package (mynaui, or SimpleIcons, which 40 of the 77 custom icons re-export) releases a new version, **the CMS and the portfolio must update together, automatically.** `packages/icons` is what both track: the portfolio draws through its resolver, and the CMS picker is generated from that same resolver.

## Goals

1. Upgrade Strapi from 5.61.1 to the current 5.65.x line.
2. Remove the 14 unused plugins and the unused GraphQL plugin.
3. Replace `strapi-plugin-icons-field` with our own small icon custom field that **stores the icon name**, so chosen icons follow every package update.
4. Offer the owner's custom icons (`packages/icons/src/custom`, 77 today) in the picker next to mynaui.
5. Automate icon package updates (`@mynaui/*` and `@icons-pack/react-simple-icons`) in one pull request that also regenerates the picker's list, guarded by tests, auto-merged unless an icon name disappears.
6. Leave a clear path for **SVG uploads in the admin** (later phase, below) without reworking the field or the picker.

## Non-goals

- GraphQL for the analytics dashboard (see "Revisit triggers").
- ~~SimpleIcons brand logos in the picker on their own~~: reversed by the owner on 2026-12-04; brands are in the picker through a separate brand list (see "Brand icons").
- SVG uploads in this release (designed below as a later phase).
- Changing any content model other than the icon fields' type.

## Anti-goals (a failure even if it works)

- An editor can pick an icon the portfolio cannot draw, or the portfolio shows the fallback icon for something an editor picked.
- The live admin's icon picker is empty after a deploy.
- An icon package update merges while the CMS picker still offers the old set.
- An update silently removes an icon that stored content uses.

## Current state (2026-11-27)

- **Strapi** 5.61.1 (`apps/cms`), React 18 (Strapi 5 peer). 5.64.0 (2026-11-25) never got a patch release; 5.65.0 was published 2026-12-02 (checked 2026-12-04).
- **Two lockfiles** (CONTEXT.md, "CMS has two lockfiles"): the workspace uses the root `pnpm-lock.yaml`; Railway and the Dockerfiles install `apps/cms` standalone from `apps/cms/pnpm-lock.yaml`, where `apps/cms/package.json`'s own `pnpm.overrides` apply. Any dependency change runs `pnpm install --ignore-workspace --lockfile-only` in `apps/cms`.
- **Railway build**: `pnpm install && pnpm build` (`apps/cms/railway.json`, Nixpacks). Nothing in it runs `icons.sh`.
- **Icon field today**: `strapi-plugin-icons-field` (`publicPath: 'icons'`) lists SVGs from `apps/cms/public/icons/`, which is gitignored and filled by hand with `icons.sh` (installs `ICON_LIST`, copies SVGs into `mynaui-regular`, `mynaui-solid`; 1,272 each). The live admin's picker is therefore probably empty. The plugin **stores the SVG markup** in each entry: the portfolio's `getIconComponent` (`packages/icons/src/registry.ts`) returns stored `<svg` strings as-is, and `IconRenderer` injects them through `react-inlinesvg`.
- **Icon field usage**: 15 attributes use `plugin::icons-field.icon` (`grep -rho '"customField": "[^"]*"' apps/cms/src`). The plugin registers the field as Strapi type **`text`**, so the column is `text` and holds long SVG strings.
- **Versions**: CMS `@mynaui/icons ^0.4.11` (SVG package, standalone lockfile); portfolio and `@aazucena/icons` `@mynaui/icons-react ^0.4.11` (root lockfile). Nothing checks they match. Latest mynaui is 0.4.12. `@aazucena/icons` also depends on `@icons-pack/react-simple-icons ^13.15.1` (latest 13.16.0).
- **Custom icons**: 77 components in `packages/icons/src/custom`; 40 of them re-export a SimpleIcons component (GitHub, Docker, Node.js, GraphQL, Strapi, Kofi…), the rest are hand-drawn.
- **The CMS cannot import workspace packages**: it installs standalone, so `@aazucena/icons` is unreachable from its build.
- **`@mynaui/icons` ships `meta.json`**: per icon (1,310), its search `tags` and the `regular` and `solid` path data (about 1.5 MB with the SVG files; the package as a whole is about 14 MB with its fonts).
- **Resolver**: `getIconComponent` resolves, in order, inline SVG, aliases, custom icons, mynaui exports (PascalCase names such as `Heart`), SimpleIcons (`Si*`), then a fallback.
- **No dependency bot**; CircleCI runs only on `main`.
- **Plugin usage** (schemas and config): used: icons-field, color-picker, sortable-list, phone-validator-5, advanced-fields (checkbox), navigation, config-sync, documentation, publisher, sortable-entries, duplicate-button, preview-button, sentry, redis, rest-cache, cloudinary-media-library, upload. Unused: combobox, liquid-templates, multiselect-field, multi-select, code-editor-custom-field, country-select, location-picker, table-field, tagsinput, timezone-select, video-field, strapi-advanced-uuid, ckeditor, cloud (disabled). GraphQL is enabled but no app or service calls `/graphql`. `seo` is configured but disabled and not installed.
- **Audit warnings waiting upstream** (backlog): `adm-zip` via config-sync, `@graphql-tools/utils` via plugin-graphql, `zod` 3 via cloudinary-media-library. Removing GraphQL clears the second.

## Approaches considered

**Keeping icons in step** (owner chose A):

|               | **A · Renovate + guard (chosen)**                                                | B · Scheduled CI job                   | C · CMS reads the deployed portfolio                          |
| ------------- | -------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------- |
| Update starts | Renovate opens one grouped PR for the icon packages and regenerates the manifest | A weekly job bumps both and opens a PR | The CMS build downloads the icon list from the live portfolio |
| Merge         | Auto for minor/patch when checks pass; owner approves majors                     | Same                                   | Automatic                                                     |
| Cost          | GitHub app, `renovate.json`, CI on Renovate branches                             | Hand-built bump-and-PR flow            | CMS deploys depend on the portfolio being up                  |

**The icon field** (owner chose 2):

|                             | 1 · Keep the plugin | **2 · Our own field (chosen)**                 | 3 · Fork the plugin             |
| --------------------------- | ------------------- | ---------------------------------------------- | ------------------------------- |
| Stores                      | SVG markup          | the icon name                                  | a name, after changing its code |
| Chosen icons follow updates | no (frozen copies)  | yes                                            | yes                             |
| Cost                        | none                | a small admin picker plus a one-time migration | maintaining a fork              |

**Where the field's code lives and how the picker gets its list** (owner, 2026-12-04, chose 1):

|               | **1 · Field in the app, list served by the CMS (chosen)**                                   | 2 · Local plugin, list served by the CMS                                   | 3 · Field in the app, list bundled into the admin |
| ------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------- |
| Code          | `apps/cms/src/icon-field/{server,admin}`, wired from `src/index.ts` and `src/admin/app.tsx` | `apps/cms/src/plugins/icon-field`, its own package                         | same as 1                                         |
| Picker's list | an admin-only CMS route serving the manifest; save validation reads the same list           | same                                                                       | a JSON file in the admin bundle (2–3 MB, lazy)    |
| Uploads later | an icon content type merged into the same route                                             | same, under one plugin namespace                                           | rework: the list has to move to a route           |
| Build cost    | none (compiles with `strapi build`)                                                         | a plugin build step in Railway and both Dockerfiles, deps in two lockfiles | none                                              |

Strapi 5 documents app-level custom fields (registered in the global `register` functions) as supported; only Marketplace distribution needs a plugin. Moving to a plugin later changes the field id in 15 schemas but not the column, so it needs no data migration.

**Source of the picker's list** (owner, 2026-12-04): the first version of this design built the mynaui part at CMS build from the CMS's own `@mynaui/icons` and committed the custom part. The owner chose to **track `packages/icons` only**: one monorepo script generates the whole list with the real resolver and commits it into the CMS. It removes the second mynaui copy, the cross-lockfile version check, and any chance of the CMS re-implementing the resolver's aliases and order.

## Design

### Our icon field (registered in the app)

- One app-level custom field, `global::icon`, registered in `src/index.ts` (server) and `src/admin/app.tsx` (admin). Its code lives in `apps/cms/src/icon-field/` (`server/`, `admin/`, `shared/`).
- **Stored as Strapi type `text`**, the same type the old plugin registers, so switching the 15 attributes never changes the column. (`string` would be `varchar(255)`: Strapi could narrow the column and cut stored SVGs before the migration reads them.)
- **Value**: the resolver name the portfolio already understands: a mynaui export name (`Heart`, `ArrowRight`, `HeartSolid` for the solid style) or a custom icon name (`Kofi`). No SVG is stored.
- **Server**: an admin-only route, `GET /icon-field/icons`, serves the manifest. The server code **imports** the JSON (`resolveJsonModule`), so `strapi build` emits it into `dist/`; a path-based `fs` read could miss it after the build. It is loaded once and kept in memory.
- **Save validation is a document middleware** (`strapi.documents.use`): Strapi custom fields have no save hook of their own, so the middleware checks every `global::icon` attribute (including inside components and dynamic zones) on create and update. Save validation uses the same list (rules in "Calls made after the builder check": a value equal to what is stored is accepted, so legacy entries still save).

### The picker

```
┌ Icon ──────────────────────────────────────────┐
│ [♥] Heart                          [Change ▾]  │
├────────────────────────────────────────────────┤
│ 🔍 love_                 Style: (Regular|Solid) │
│ Source: [All] [Mynaui] [Custom] [Brands]       │
│ ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐                       │
│ │♥ ││♡ ││✚ ││★ ││☺ ││… │   6 of 1,387          │
│ └──┘└──┘└──┘└──┘└──┘└──┘                       │
└────────────────────────────────────────────────┘
```

- Built with Strapi's design system; keyboard reachable (search, arrow keys through the grid, Enter selects, Escape closes).
- **One tile per shape** with a Regular/Solid switch (author's call, owner did not object): about 1,310 mynaui shapes plus the custom icons, instead of 2,620+. The switch picks `Heart` or `HeartSolid`; icons with one style ignore it.
- **Search** matches the name and the tags. Mynaui tags come from `meta.json`; custom icons have none, so their names split into words (`ClickHouse` matches "click house").
- **Source filter**: All, Mynaui, Custom, Brands. The brand list loads only when Brands is chosen or a search runs under All.
- An unknown stored value shows "unknown icon" with the raw name; a stored SVG shows "legacy icon, please re-pick". Never a blank.

### The icon list (`icon-manifest.json`)

- **One source, `packages/icons`.** A script in that package (for example `pnpm --filter @aazucena/icons manifest`) walks every name the picker should offer and asks the real `getIconComponent` what it draws:
  - mynaui names come from `@mynaui/icons/meta.json` (kebab-case to PascalCase, `Solid` suffix for the solid style, matching `@mynaui/icons-react` exports). `@mynaui/icons` becomes a **dev dependency of `packages/icons`**, pinned to the same version as `@mynaui/icons-react`, used only for names and tags;
  - custom names and aliases come from the package's own exports;
  - each name is rendered to static SVG with React server rendering, so a name a custom icon or alias shadows (`Bug`, `Download`, `Image`, `Twitter`…) shows the custom drawing, exactly as the site does. SimpleIcons-backed custom icons render the same way.
- **No npm package**: the manifest is a committed file, `@aazucena/icons` stays private and unpublished, and the field is app code, not a plugin package. The only dependency change in the CMS is dropping `@mynaui/icons`.
- **Output**: `apps/cms/src/icon-field/icon-manifest.json`, committed: `{ version, icons: [{ name, source: 'mynaui' | 'custom', style: 'regular' | 'solid', tags, svg }] }`, with `version` recording the mynaui and SimpleIcons versions it was built from. About 1.5 MB.
- The CMS drops `@mynaui/icons`; `icons.sh` and `public/icons` retire. The picker can't be empty after a deploy because Railway builds nothing for it.

### Brand icons (`brand-manifest.json`, owner 2026-12-04)

- Every SimpleIcons component (`Si*`, about 3,470) is offered under its resolver name (`SiGithub`), which the portfolio already draws (resolver step 5). Stored values stay bare names.
- They live in a **second generated file**, `apps/cms/src/icon-field/brand-manifest.json` (same shape, `source: 'simple-icons'`, about 5 MB), so the main list stays about 2.3 MB. Tags are the name words without the `Si` prefix.
- A second admin route, `GET /icon-field/icons/brands`, serves it; the picker fetches it lazily (Brands filter, or a search under All). Save validation and the migration's `--check` accept names from both files.
- The CMS turns on response compression (`strapi::compression`), so the two lists cost roughly a quarter of their size over the wire.
- Guards 1, 3 and 5 cover both files; Renovate regenerates both. A SimpleIcons major that drops brands fails guard 5 for the owner to approve.

### Later phase: SVG uploads (not in this release)

Designed now so this release doesn't block it:

- An icon content type (for example `api::custom-icon.custom-icon`: `name`, `svg`, `style`, `tags`) edited in the admin.
- **Sanitised on the server at upload**: scripts, event handlers, external references and `foreignObject` are stripped (a vetted sanitiser, not hand-written rules), because the SVG is drawn on the public portfolio.
- **Names can't collide**: an upload whose name is in the manifest is refused, so it can't shadow a mynaui or custom icon.
- `GET /icon-field/icons` merges the manifest and the uploaded icons; the picker and validation need no change.
- The portfolio fetches uploaded icons at build time and `getIconComponent` gains one more lookup after custom icons. This breaks "every icon is in a package", so that phase brings its own guard (every stored name resolves against manifest plus uploads).

### Migration of stored values

A one-time Strapi migration (or script run on the owner's go) for the 15 attributes:

1. For each entry, normalise the stored SVG and match it against the manifest (mynaui regular and solid, then custom).
2. On a match, store the name. On no match, leave the value, and add the entry to a report (content type, entry, field) for the owner to re-pick.
3. Switch the 15 schema attributes from `plugin::icons-field.icon` to the new field, then uninstall `strapi-plugin-icons-field`.

A dry run prints the match rate and the unmatched list before anything is written. A database backup comes first.

### Guards

1. **Manifest is fresh**: the committed `icon-manifest.json` equals a fresh generation from `packages/icons`. This replaces the earlier cross-lockfile version check: mynaui and SimpleIcons now live only in the root lockfile.
2. **Exact pins**: `@mynaui/icons-react`, `@mynaui/icons` and `@icons-pack/react-simple-icons` use exact versions in every `package.json` that declares them, and the two mynaui packages share one version.
3. **Every preview is what the site draws**: each manifest entry's SVG equals the render of the component `getIconComponent` returns for its name (not only "not the fallback").
4. **Every stored icon draws**: a check (run against a Strapi export or the local database) that each stored value resolves; part of the migration report and re-runnable later.
5. **No icon disappears unnoticed**: CI compares the manifest on the branch with the one on `main` and lists added, redrawn and removed names. A removed name fails the merge check, so the owner approves it by hand whatever the version number says (SimpleIcons majors remove brands for trademark reasons; mynaui is `0.x`, where a minor can break). A removed SimpleIcons brand also breaks the type check of the custom icon re-exporting it.

### Renovate (icon packages)

- **One group**: `@mynaui/icons-react`, `@mynaui/icons` and `@icons-pack/react-simple-icons`. Its pull request bumps `packages/icons` and the portfolio, regenerates `icon-manifest.json` in Renovate's post-upgrade step, and adds a patch changeset for `@aazucena/icons`. Only this group is enabled; widening Renovate is a later decision.
- **Renovate merges the pull request itself** (`platformAutomerge` off) on a later run, only when the branch's status checks, including the guards, passed and no icon name was removed (guard 5); otherwise it waits for the owner. Renovate does not automerge a branch with no passing checks unless `ignoreTests` is set, and it isn't.
- CircleCI runs the guards and the type checks on `renovate/*` branches (today it runs only on `main`). Those checks gate Renovate's own merge; they are not required on `main`, because the job doesn't run on other branches.
- Runs self-hosted from a scheduled CircleCI job and targets `main` (owner decisions below). It starts working after the next-release merge, because `renovate.json`, the generator and the guards land with it.

### Strapi upgrade and cleanup

- Upgrade `@strapi/strapi` and the official `@strapi/*` plugins to the current 5.65.x release (5.64.0 never got a patch; 5.65 will have soaked by the batched release), in both lockfiles. Follow the Strapi upgrade tool (`npx @strapi/upgrade`) for any codemods.
- Remove the 14 unused plugins and `@strapi/plugin-graphql`, from `package.json`, `config/plugins.ts`, `plugins.sh`, and any generated types; remove the disabled `seo` and `cloud` config blocks.
- Drop the `@strapi/design-system` 2.2.0 override if 2.4.0 (or Strapi's declared version) builds and the admin works.
- Regenerate `types/generated` and the documentation plugin's output only through the running container; `full_documentation.json` stays uncommitted (owner rule).

## Verification

- Unit tests: manifest generation (names, styles, tags, count against `meta.json`, shadowed names show the custom drawing), name conversion against `@mynaui/icons-react` exports, the manifest diff (added, redrawn, removed), migration matching on fixtures (regular, solid, custom, unknown), field validation, the route refusing non-admin requests.
- The five guards above, in CI.
- Local Strapi (container): admin loads; the picker searches, selects and saves a mynaui icon, a solid icon and a custom icon; an entry with an unknown value shows the warning; each kept plugin's admin page opens.
- Portfolio with local Strapi data after migration: pages that show icons render them (no fallback), checked in the browser.
- `pnpm audit` in `apps/cms` before and after; the GraphQL warnings gone.
- No production deploy or data migration without the owner's go.

## Calls made after the builder check (author's, for the owner to check)

- **Count correction**: `@mynaui/icons` 0.4.11 ships 1,310 regular and 1,310 solid SVGs (not 1,272; the local folder was older). Kebab-case to PascalCase, with `Solid` for the solid set, maps every file to a real `@mynaui/icons-react` export.
- **The picker previews what the portfolio draws.** Nine names resolve to something other than mynaui on the site: custom icons `Bug`, `BugSolid`, `Download`, `Image`, and aliases `Twitter`, `X`, `Instagram`, `Facebook`, `Twitch`. The manifest applies the portfolio's own resolution order (aliases, custom, mynaui), so a shadowed mynaui icon is not offered and the name's preview is the custom drawing. Values stay bare names, no prefix. Guard 3 checks "the preview is the component the resolver returns", not only "not the fallback". The migration's dry run lists entries whose look would change because their stored mynaui SVG maps to a shadowed name.
- **Old values keep rendering.** The resolver's inline-SVG branch (and `IconRenderer`'s SVG path) stays as a bridge until the migration report is empty. Server validation accepts a value equal to what is already stored (so unmatched legacy entries can still be edited and published, including publisher's scheduled publishes) and rejects only new values that are not in the manifest. The admin shows a "legacy icon, please re-pick" warning on those.
- **More than one stored shape.** `packages/api/src/transformers/web-link.ts` reads `icon.name` and `icon.family`, so some stored values are objects, not SVG strings. The migration handles SVG strings, `{ name, family }` objects and plain names; the transformers read the new bare-name string, and `RelatedLinks` uses `getIconComponent` instead of `dangerouslySetInnerHTML` once its data is migrated.
- **Exact pins** (updated 2026-12-04): `apps/portfolio` and `packages/icons` move to exact `@mynaui/icons-react` `0.4.12`, `packages/icons` adds `@mynaui/icons` `0.4.12` as a dev dependency and pins `@icons-pack/react-simple-icons` to `13.16.0`; `apps/cms` drops `@mynaui/icons`. Guard 2 enforces it.
- **Matching legacy SVGs** now reads the manifest's SVGs (mynaui and custom), so the migration and the picker agree on what each name looks like.

## Left to the builder

The field code's internal structure; how the generator enumerates custom names and aliases (exports or a list exported by `registry.ts`); how the admin input caches the route's response; migration mechanism (Strapi migration file or script); Renovate schedule and labels; the Strapi upgrade's codemod details.

## Owner decisions (2026-11-27), replacing the open questions

- **Renovate runs from our own CI**: a scheduled CircleCI job runs Renovate self-hosted (a GitHub token stored in CircleCI), so it can regenerate the manifest after each icon package bump and add the changeset (the CMS lockfile no longer changes on icon bumps, since the CMS drops `@mynaui/icons`). An icon package bump gives `@aazucena/icons` a patch changeset (author's call; Renovate's post-upgrade step writes it). The hosted Renovate app is not used.
- **Renovate's PRs target `main` now**, not waiting for `phase-5/next-release` to merge.
- **Navigation icons are in scope**: the navigation plugin's free-text kebab-case `icon` moves to the same names the icon field uses (a navigation plugin custom field if it supports one, otherwise a validated string), the 10-entry map in `apps/portfolio/src/lib/utils/icons.ts` is replaced by `getIconComponent`, and the migration converts existing navigation icon values (kebab-case to the resolver's names) and reports any that don't resolve.

## Owner decisions (2026-12-04)

- **Custom SVGs come in two steps**: icons kept in code (`packages/icons/src/custom`) in this release; SVG uploads in the admin later, designed above so they plug into the same route.
- **Field in the app, list served by the CMS** (approach 1 above).
- **`packages/icons` is the single source** of the picker's list, generated with the real resolver and committed into the CMS.
- **SimpleIcons joins the grouped update** with mynaui, since 40 custom icons re-export it.
- **SimpleIcons brands join the picker** as a separate, lazily loaded brand list with its own route, plus response compression (owner chose this over one combined 7.4 MB list or a hand-picked allow-list).
- **Renovate approved as a new tool** after reading its docs (https://docs.renovatebot.com/, made by Mend.io, open source, run as the self-hosted CLI from CircleCI; no Mend account). Its setup (GitHub token in CircleCI as `RENOVATE_TOKEN`, the weekly scheduled pipeline, after the migration's `--check` exits 0) is a manual owner step in the batched pre-release runbook.

## Production steps (join the batched runbook)

The plan writes these into an owner runbook in `apps/cms/README.md`; listed here so the combined runbook includes them: database backup; migration dry run, then the real run on the owner's go; the Renovate GitHub token in CircleCI; the weekly Renovate pipeline once `--check` exits 0.

## Revisit triggers

- **GraphQL** returns if the analytics dashboard starts showing or editing portfolio content live across several content types, or a second client (native app, third party) consumes the content. Re-adding is one install.
- **Journey enrichment** goes to the ClickHouse project as a content dimension (url to title, type and tags), fed by the same Strapi extractor the retrieval project builds; no Strapi call at view time.
