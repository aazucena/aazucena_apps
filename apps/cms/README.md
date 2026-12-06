# 🚀 Getting started with Strapi

This Strapi CMS is configured to run with Docker Compose using PostgreSQL 16 + pgVector extension.

## Prerequisites

- Docker Compose v2.40.3+
- pnpm v10.21.0+

## Quick Start (Docker Compose - Recommended)

### 1. Start Docker Services

From the project root directory (`aazucena_apps/`):

```bash
docker compose up -d
```

This will:

- Build the Strapi container
- Start PostgreSQL 16 with pgVector extension
- Create a persistent volume for database data
- Expose Strapi on `http://localhost:1337`
- Expose PostgreSQL on `localhost:5432`

### 2. View Logs

```bash
# View all logs
docker compose logs -f

# View Strapi logs only
docker compose logs -f strapi

# View PostgreSQL logs only
docker compose logs -f postgres
```

### 3. Access Strapi Admin Panel

**URL:** http://localhost:1337/admin

On first access, you'll be prompted to create a super admin account.

### 4. Stop Containers

```bash
docker compose down
```

### 5. Rebuild After Changes

```bash
docker compose up -d --build
```

## 🔌 Plugin Installation

Strapi CMS uses a collection of plugins to enhance functionality. The `plugins.sh` script automates the installation of all required plugins.

### Available Plugins

`plugins.sh` installs these 17 packages (`apps/cms/package.json` is the source of truth):

1. **@strapi/provider-upload-cloudinary**: stores uploaded media in Cloudinary
2. **@strapi-community/cloudinary-media-library**: picks existing Cloudinary assets from the media library
3. **@strapi/plugin-documentation**: generates the OpenAPI documentation for the API
4. **@strapi/plugin-sentry**: reports server errors to Sentry
5. **@strapi/plugin-color-picker**: color field
6. **strapi-plugin-preview-button**: opens a draft entry on the portfolio
7. **strapi-plugin-navigation**: the site menus the portfolio reads
8. **strapi-plugin-duplicate-button**: duplicates an entry from the list view
9. **strapi-plugin-config-sync**: exports and imports admin configuration as files
10. **strapi-plugin-publisher**: schedules publish and unpublish
11. **strapi-phone-validator-5**: phone number field
12. **strapi-plugin-sortable-entries**: drag-to-order entries in a collection
13. **strapi-plugin-sortable-list**: drag-to-order items in a list field
14. **@webbycrown/advanced-fields**: extra field types for the Content-Type Builder
15. **@strapi-community/plugin-rest-cache**: caches REST responses
16. **@strapi-community/plugin-redis**: the Redis connection the cache uses
17. **@strapi-community/provider-rest-cache-redis**: stores the REST cache in Redis

The icon field is not a plugin: it is an app-level custom field (`global::icon`, see "The icon field" below).

### How to Use plugins.sh

**From the `apps/cms/` directory:**

```bash
# Make the script executable (first time only)
chmod +x plugins.sh

# Run the installation script
./plugins.sh
```

**What the script does:**

1. **Installs all plugins** - Adds all 10 plugins to the Strapi project using pnpm
2. **Resolves dependencies** - Runs `pnpm i --ignore-workspace` to ensure all dependencies are properly installed
3. **Rebuilds Docker containers** - Rebuilds the Docker image with `--no-cache` to include the new plugins

### Why `pnpm i --ignore-workspace`?

The `--ignore-workspace` flag tells pnpm to install dependencies in the current package (`apps/cms`) without considering the monorepo workspace configuration. This is necessary because:

- Strapi plugins expect to be installed directly in the Strapi project
- Workspace hoisting can cause module resolution issues for Strapi plugins
- It ensures plugins are available in the correct `node_modules` directory

### Why `docker compose build --no-cache`?

The `--no-cache` flag forces Docker to rebuild the image from scratch without using cached layers. This is critical after plugin installation because:

- **Ensures fresh dependencies** - New plugins and their dependencies are properly included in the Docker image
- **Prevents stale builds** - Cached layers might contain old dependency snapshots
- **Guarantees consistency** - The rebuilt image exactly matches your local `package.json` and `pnpm-lock.yaml`
- **Avoids runtime errors** - Prevents "module not found" errors when starting the container

### Important Notes

- **Strapi v5 Compatibility**: All plugins listed are compatible with Strapi v5. However, some community plugins may lag behind official releases. Always check plugin documentation for the latest compatibility information.

- **Plugin Configuration**: After installation, most plugins require configuration in `config/plugins.ts` or through the Strapi admin panel. Refer to each plugin's documentation for setup instructions.

- **Development vs Production**: Some plugins (like Sentry) require different configurations for development and production environments. Use environment variables in `config/plugins.ts` to manage this.

- **Container Restart Required**: After running `plugins.sh`, you must restart the Docker containers for changes to take effect:

  ```bash
  docker compose down
  docker compose up -d
  ```

- **Manual Installation Alternative**: If you prefer installing plugins individually, you can run:
  ```bash
  pnpm add <plugin-name>
  pnpm i --ignore-workspace
  docker compose build --no-cache
  docker compose up -d
  ```

### Plugin Documentation Links

- [Cloudinary upload provider](https://www.npmjs.com/package/@strapi/provider-upload-cloudinary)
- [Cloudinary media library](https://www.npmjs.com/package/@strapi-community/cloudinary-media-library)
- [Documentation plugin](https://docs.strapi.io/cms/plugins/documentation)
- [Sentry plugin](https://docs.strapi.io/cms/plugins/sentry)
- [Color picker](https://www.npmjs.com/package/@strapi/plugin-color-picker)
- [Preview button](https://www.npmjs.com/package/strapi-plugin-preview-button)
- [Navigation](https://www.npmjs.com/package/strapi-plugin-navigation)
- [Duplicate button](https://www.npmjs.com/package/strapi-plugin-duplicate-button)
- [Config sync](https://www.npmjs.com/package/strapi-plugin-config-sync)
- [Publisher](https://www.npmjs.com/package/strapi-plugin-publisher)
- [Phone validator](https://www.npmjs.com/package/strapi-phone-validator-5)
- [Sortable entries](https://www.npmjs.com/package/strapi-plugin-sortable-entries)
- [Sortable list](https://www.npmjs.com/package/strapi-plugin-sortable-list)
- [Advanced fields](https://www.npmjs.com/package/@webbycrown/advanced-fields)
- [REST cache](https://www.npmjs.com/package/@strapi-community/plugin-rest-cache)
- [Redis](https://www.npmjs.com/package/@strapi-community/plugin-redis)
- [REST cache Redis provider](https://www.npmjs.com/package/@strapi-community/provider-rest-cache-redis)

## 🎨 The icon field

Content types and components pick icons through our own custom field, `global::icon` (Strapi type `text`). It stores a bare name such as `Heart`, `HeartSolid` or `Kofi`: no SVG, no prefix. The portfolio turns the name into a drawing through `getIconComponent` and `getNavigationIcon` in `@aazucena/icons`, so a stored icon follows every package update. Design: [strapi-update-and-icon-field.md](../../docs/features/strapi-update-and-icon-field.md).

**Where the list comes from.** `packages/icons` generates two committed files in `apps/cms/src/icon-field/`: `icon-manifest.json` (mynaui plus our custom icons, 2,720 entries) and `brand-manifest.json` (simple-icons brands, 3,472 entries). The picker loads the main list from `GET /icon-field/icons` and the brands lazily from `GET /icon-field/icons/brands`; both routes need an admin login.

**Regenerate after changing an icon.** After editing a custom icon in `packages/icons/src/custom`, or bumping an icon package by hand:

```bash
pnpm --filter @aazucena/icons manifest
pnpm --filter @aazucena/icons manifest:diff <old.json> <new.json>   # lists added, redrawn and removed names; exit 1 when a name was removed
pnpm --filter @aazucena/icons changeset:icons                       # writes the changeset for an icon package update
```

Never edit the manifests by hand; a test fails when they differ from a fresh generation.

**Save rule.** A save (create, update or clone) is refused with a 400 unless the value is in either list or equals the value already stored. That keeps unmigrated legacy values editable and everything else a real icon name. Known limits: filling a locale from another locale is refused when the source carries an unmigrated legacy icon inside a component, and duplicating a repeatable component item that holds an unmigrated legacy icon is refused (400) until that icon is re-picked. Re-pick the icon first.

**Navigation icons.** The navigation plugin keeps `icon` in each item's `additionalFields` JSON, outside the icon field, so a separate check (`src/icon-field/server/navigation.ts`, db lifecycles on `plugin::navigation.navigation-item`) refuses a create or update whose icon is not empty, not a name from either list, and not a legacy kebab name such as `clock-circle` whose PascalCase form is in the lists. Kebab names stay accepted because the plugin re-saves the whole tree on every save, and production keeps them until the migration runs. The plugin turns the refusal into its own message, "Unable to save a navigation. Check developer tools."; the response in the browser's network tab names the field and the bad value.

**Picker states.** An unknown stored name shows "unknown icon" with the raw name. A stored SVG shows "legacy icon, please re-pick". The picker is never blank.

**Guards.**

| Guard                                | Where it runs                                                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Manifests are fresh                  | `packages/icons/scripts/manifest/__tests__/manifest.test.ts` (`committed manifest is fresh`, `committed brand manifest is fresh`) |
| Exact icon package pins              | `packages/icons/src/__tests__/pins.test.ts`                                                                                       |
| Every preview is what the site draws | `packages/icons/scripts/manifest/__tests__/manifest.test.ts` (main list and brands)                                               |
| Every stored value draws             | `node scripts/migrate-icons.js --check` (exit 1 while a stored value is not an icon name)                                         |
| No icon disappears unnoticed         | CircleCI `icons_guard`: `manifest:diff` against `main` fails when a name was removed                                              |

The save rule above is enforced by the CMS itself (`src/icon-field/server/middleware.ts`, tests beside it). The guard tests, the CMS tests and the `@aazucena/api` tests also run on `main` in CircleCI's `test_packages` job.

### Renovate keeps the icon packages current

[Renovate](https://docs.renovatebot.com/) ([source](https://github.com/renovatebot/renovate)) opens pull requests when a dependency releases. It is new to this project, and it only watches `@mynaui/icons`, `@mynaui/icons-react` and `@icons-pack/react-simple-icons` (`renovate.json`).

It runs self-hosted from CircleCI at no cost: the `renovate` workflow (config in `.circleci/renovate-config.js`) runs when the pipeline parameter `run_renovate` is true. Icon updates then arrive as tested pull requests instead of silent drift between the CMS picker and the portfolio:

- One pull request per release, pinned to exact versions, opened at least 7 days after the release (`minimumReleaseAge`).
- Renovate's post-upgrade step reinstalls, regenerates both manifests and writes a changeset.
- CircleCI runs `icons_guard` on `renovate/*` branches (`icon_updates` workflow). Renovate merges the pull request itself on a later run, and only when `icons_guard` passed (`platformAutomerge` is off, and Renovate doesn't automerge a branch with no passing status checks). A removed name fails it, and that pull request waits for you.
- A `renovate/*` branch pushed by hand before this branch is merged fails `icons_guard` at `git show FETCH_HEAD:...`, because the manifests are not on `main` yet. The job fetches `main` over HTTPS from the public repository, since it has no checkout step and so no SSH key.

## 🧭 Owner runbook: icon field and the Strapi 5.65 upgrade

This is one of the next-release runbooks (see `docs/next-release-backlog.md`); they run together in one session with one merge. The weekly Renovate schedule starts last, after the migration's `--check` exits 0, so no icon update can land on data that isn't migrated yet.

**Before the merge:**

1. **Back up the production database.** From a shell with the Railway CLI linked to the project, run it against the Postgres service, where `DATABASE_PUBLIC_URL` is normally defined: `railway run --service <postgres service> sh -c 'pg_dump --format=custom --file icons-before.dump "$DATABASE_PUBLIC_URL"'`. The single quotes matter: they make the variable expand inside Railway's environment, not in your local shell. `<postgres service>` is whatever you named it in Railway; any `pg_dump` against the production connection string works too. Keep the dumps until step 10 passes.
2. **Add `RENOVATE_TOKEN` to CircleCI.** Create a fine-grained GitHub token limited to the `aazucena/aazucena_apps` repository, with these repository permissions (from [Renovate's GitHub page](https://docs.renovatebot.com/modules/platform/github/), "Running using a fine-grained token"): Contents read and write, Pull requests read and write, Issues read and write, Commit statuses read and write, Dependabot alerts read-only (Metadata read-only comes with every token). Leave Workflows off: the page's table lists it, but its authentication text says the `workflow` scope is only needed to update GitHub Actions files, and this repo has none. If Renovate's push is rejected over a workflow file, add Workflows then. The page's Members permission is organization-level and doesn't apply to a personal repository. Store it as a CircleCI project environment variable named `RENOVATE_TOKEN`. Never put it in a file.

**The merge:** shared with the other runbooks. Railway deploys the CMS on Strapi 5.65 with the new field. Stored values stay as they are, and the save rule accepts them as legacy values.

**After the merge:**

3. **Dry run.** In a shell on the CMS service on Railway (`railway ssh`, or the dashboard shell), from `/app` (where `package.json` sits):

   ```bash
   node scripts/migrate-icons.js --report .tmp/icon-migration-report.json
   ```

   It changes nothing. It prints counts per content type and component, and lists unmatched values in the report.

4. **Read the report.** Matched values become names. Stored SVGs for names that now draw a custom icon (`Bug`, `Download`, `Image`, `Twitter`, `X`, `Instagram`, `Facebook`, `Twitch`) never match, so expect them in the list.
5. **Back up again**, right before the write, the same way as step 1: `railway run --service <postgres service> sh -c 'pg_dump --format=custom --file icons-before-write.dump "$DATABASE_PUBLIC_URL"'`.
6. **Write.**

   ```bash
   node scripts/migrate-icons.js --write
   ```

   One transaction per content type. It writes the column directly, so each row keeps its `updatedAt` and no lifecycle or webhook fires.

7. **Check.**

   ```bash
   node scripts/migrate-icons.js --check
   ```

   Exit 1 means unmatched values remain.

8. **Update the navigation icon hint.** The navigation plugin stores its settings in the database and prefers them over `config/plugins.ts`, so production still shows the old hint, `MynaUI icon name (e.g., "briefcase")`. In the admin, open Settings, Navigation, and under "Custom fields settings" edit the `icon` field (edit, never remove: removing a custom field deletes its value from every item). Set the label to `Icon Name`, the description to `Icon name from the icon list (e.g. "Briefcase", "ClockCircle")` and the placeholder to `Briefcase`, then save. "Restore configuration" on the same page reloads everything from `config/plugins.ts` instead, which also resets any other navigation setting changed in the admin.
9. **Refresh what visitors see.** The write bypasses Strapi's REST cache, so purge it: the cache lives in the Redis service (`rest-cache` with the `redis` provider, connection `default`, database `REDIS_DB`, default 0, see `config/plugins.ts`). From a shell that has `redis-cli` and the CMS service's Redis variables, run `REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli -h "$REDIS_HOST" -p "$REDIS_PORT" -n "${REDIS_DB:-0}" FLUSHDB` (leave out `REDISCLI_AUTH=...` if `REDIS_PASSWORD` is empty). `REDISCLI_AUTH` keeps the password off the process list, where `-a` would show it. `FLUSHDB` clears everything in that database; only `rest-cache` uses it. Entries also expire after one hour. Then trigger the portfolio rebuild the way a content change normally does: the Strapi webhook that calls Vercel (set up in `docs/strapi-content-types-guide.md`, "Webhook Setup"). The migration fires no webhooks, so if Settings, Webhooks has none, redeploy the portfolio on Vercel.
10. **Re-pick the unmatched entries.** Open each one from the report in the admin, choose an icon, save. Re-run `--check` until it exits 0. Production `--check` at 0 is also the signal that the portfolio's inline-SVG branch can go (backlog).
11. **Start Renovate last.** In CircleCI, create a scheduled pipeline, weekly, on `main`, with the parameter `run_renovate: true`. Renovate opens the pull request on one run and merges it on a later run, only when `icons_guard` passed, so a merge lands on the run after the pull request opens.

A Renovate pull request that fails `icons_guard` only because names were removed is reviewed and merged by hand. Check the removed names against the content you have (`--check` after the merge shows a stored value that stopped drawing).

**Rollback.** Pick the dump by what you are undoing. `pg_restore --clean` drops and recreates every object in the dump, so anything saved after the dump is lost.

- **Undo the icon write only** (the 5.65 release stays): restore `icons-before-write.dump`.

  ```bash
  railway run --service <postgres service> sh -c 'pg_restore --clean --if-exists --no-owner --dbname "$DATABASE_PUBLIC_URL" icons-before-write.dump'
  ```

- **Roll back the whole release:** first redeploy the previous CMS deployment in Railway (CMS service, Deployments, the deployment before the merge, Redeploy), then restore `icons-before.dump` from step 1. Never restore `icons-before-write.dump` under the old release: Strapi 5.65 had already changed the schema when that dump was taken.

  ```bash
  railway run --service <postgres service> sh -c 'pg_restore --clean --if-exists --no-owner --dbname "$DATABASE_PUBLIC_URL" icons-before.dump'
  ```

Either way, purge the cache and rebuild the portfolio afterwards (step 9).

## Local Development (Without Docker)

If you prefer running Strapi locally without Docker:

### `develop`

Start your Strapi application with autoReload enabled. [Learn more](https://docs.strapi.io/dev-docs/cli#strapi-develop)

```bash
pnpm develop
```

### `start`

Start your Strapi application with autoReload disabled. [Learn more](https://docs.strapi.io/dev-docs/cli#strapi-start)

```bash
pnpm start
```

### `build`

Build your admin panel. [Learn more](https://docs.strapi.io/dev-docs/cli#strapi-build)

```bash
pnpm build
```

**Note:** Local development requires PostgreSQL 16+ with pgVector extension installed on your system.

## ⚙️ Deployment

Strapi gives you many possible deployment options for your project including [Strapi Cloud](https://cloud.strapi.io). Browse the [deployment section of the documentation](https://docs.strapi.io/dev-docs/deployment) to find the best solution for your use case.

```
yarn strapi deploy
```

## 📚 Learn more

- [Resource center](https://strapi.io/resource-center) - Strapi resource center.
- [Strapi documentation](https://docs.strapi.io) - Official Strapi documentation.
- [Strapi tutorials](https://strapi.io/tutorials) - List of tutorials made by the core team and the community.
- [Strapi blog](https://strapi.io/blog) - Official Strapi blog containing articles made by the Strapi team and the community.
- [Changelog](https://strapi.io/changelog) - Find out about the Strapi product updates, new features and general improvements.

Feel free to check out the [Strapi GitHub repository](https://github.com/strapi/strapi). Your feedback and contributions are welcome!

## ✨ Community

- [Discord](https://discord.strapi.io) - Come chat with the Strapi community including the core team.
- [Forum](https://forum.strapi.io/) - Place to discuss, ask questions and find answers, show your Strapi project and get feedback or just talk with other Community members.
- [Awesome Strapi](https://github.com/strapi/awesome-strapi) - A curated list of awesome things related to Strapi.

---

<sub>🤫 Psst! [Strapi is hiring](https://strapi.io/careers).</sub>
