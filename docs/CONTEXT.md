## Repository Overview

**pnpm + Turborepo monorepo** for Aldrin Azucena's portfolio project.
**Package Manager:** pnpm v10.33.4 (required) | **Node:** >=22.23.4

---

## Project Structure

```
aazucena_apps/
│
│  ── Deployable apps ──
├── apps/
│   ├── portfolio/      # Astro 7 + React 19 — main portfolio (aazucena.com)
│   ├── analytics/      # AZUCENA_LYTICS — Next.js 16 telemetry dashboard
│   ├── cms/            # Strapi v5 CMS (PostgreSQL + pgVector + Cloudinary)
│   └── storybook/      # Component library host (avra.aazucena.com, 373+ stories)
│
│  ── Shared JS/TS libraries (pnpm workspace, @aazucena/* namespace) ──
├── packages/
│   ├── design-system/  # 7 tokens, 18 themes, 34 platform integrations
│   ├── ui/             # 75+ composed components (CVA + forwardRef pattern)
│   ├── forms/          # 94 templates + 98 Zod schemas (TanStack Form)
│   ├── hooks/          # animations/, data/, device/, dom/
│   ├── utils/          # domain utilities (cn(), formatters, etc.)
│   ├── types/          # TypeScript definitions
│   ├── constants/      # global constants
│   ├── animations/     # gsap/, pixi/, three/
│   ├── api/            # API clients, transformers
│   ├── layouts/        # AutoGrid, DashboardLayout, Grid
│   ├── icons/          # registry + custom icons
│   ├── analytics/      # telemetry components + services
│   ├── config/         # ESLint, TS, Prettier, Playwright configs
│   ├── context/        # AnimationContext, DataContext, PortfolioContext
│   ├── stores/         # Redux slices (interactions, journey)
│   └── visualizations/ # D3, intelligence, common
│
│  ── Docker infrastructure services (`services/*` is in the pnpm workspace; Python services are not JS packages) ──
├── services/
│   ├── clickhouse/     # OLAP analytics DB (compose + SQL migration scripts 01–07)
│   ├── websocket/      # Realtime-only Socket.IO server (TypeScript)
│   ├── intel-engine/   # Python AI/ML engine (LangChain + LangGraph)
│   ├── intel-bridge/   # Python bridge connecting intel-engine to the stack
│   └── ollama/         # Local LLM runtime (dropped — compose kept for reference)
│
│  ── Documentation ──
├── docs/
│   ├── CONTEXT.md          # Single source of truth (you are here)
│   ├── architecture.md     # Deep-dive: animation system, CMS data flow, packages
│   ├── phase-*.md          # Per-phase plans and status
│   ├── features/           # Feature specs (Rin, music player, AI forms, etc.)
│   ├── ecosystem/nodes/    # 13-node polyglot ecosystem specs
│   ├── incidents/          # Incident post-mortems
│   └── strapi/             # CMS-specific docs
│
│  ── Monorepo config ──
├── turbo.json              # Turborepo task pipeline
├── pnpm-workspace.yaml     # Workspace definition (apps/, packages/)
├── package.json            # Root scripts + tooling deps
├── pnpm-lock.yaml          # Lockfile
├── .npmrc                  # shamefully-hoist + Babel hoist (required for Vercel)
├── compose.yml             # Root Docker Compose (orchestrates services/)
│
│  ── Code quality ──
├── .eslintrc.js            # Legacy ESLint (transitional)
│   (each workspace has .lintstagedrc.json: pre-commit runs its own ESLint + Prettier)
├── .prettierrc.mjs         # Prettier config
├── commitlint.config.mjs   # Enforces conventional commit format
├── cliff.toml              # git-cliff: generates CHANGELOG.md at release time (pnpm changelog)
│
│  ── Git + CI/CD ──
├── .husky/                 # Git hooks (pre-commit → lint-staged)
├── .changeset/             # Changeset versioning config
├── .circleci/              # CircleCI pipeline config
│
│  ── AI assistant configs ──
├── .claude/                # Claude Code: agents, commands, skills, sessions
├── .gemini/                # Gemini session context
│
│  ── Deploy + editor ──
├── .vercel/                # Vercel project link
├── .vscode/                # Shared editor settings
├── .dockerignore
├── .gitignore
│
│  ── Project docs ──
└── README.md / ROADMAP.md / CHANGELOG.md / CLAUDE.md / GEMINI.md / SECURITY.md / LICENSE / NOTICE
```

**Deep architecture details:** `docs/architecture.md`

---

## Essential Commands

```bash
# Root (all workspaces)
pnpm dev                          # all apps in dev mode
pnpm build                        # build all
pnpm lint && pnpm format

# Specific apps
pnpm web:dev                      # portfolio only
pnpm analytics:dev                # analytics only
pnpm --filter portfolio build     # ⚠️ OOMs locally — machine constraint (see below)
pnpm --filter storybook dev       # Storybook on :6006

# ⚠️ Machine constraints (dev machine: 11.6GB RAM, ~3.5GB available, swap exhausted)
# Portfolio build: OOMs during SSR page rendering — deploy via Vercel instead
# Storybook build: needs 8GB heap
NODE_OPTIONS="--max-old-space-size=8192" pnpm --filter storybook build:storybook
# Local quality gate for portfolio: use type-check instead of build
pnpm --filter portfolio type-check

# Chromatic (first run captures baselines)
cd apps/storybook && pnpm chromatic

# TypeScript check (preferred quality gate over Storybook build)
cd packages/ui && pnpm tsc --noEmit
cd packages/forms && pnpm tsc --noEmit

# E2E tests (Playwright)
pnpm --filter portfolio e2e        # analytics: pnpm --filter analytics e2e
pnpm --filter portfolio e2e:full   # adds @slow tests
```

---

## Architecture Overview

**Full details:** `docs/architecture.md`

### Portfolio (`apps/portfolio/`)

- **Astro 7.4** + React 19.3 + Tailwind CSS 4 + TypeScript
- **Rendering:** Hybrid (static default, SSR for maintenance/500 pages)
- **Animation System:** `src/components/animations/Section.tsx` (174 lines) — orchestrates 8 sections via PortfolioContext + AnimationContext + DataContext
- **CMS:** Strapi → 25 API clients → Zod validators → transformers → DataContext → hooks

### Analytics (`apps/analytics/`)

- **Next.js 16** (App Router) + Redux Toolkit + TanStack Query v5 + D3.js + Vercel AI SDK
- **ClickHouse** OLAP for high-volume telemetry; Edge Runtime ingestion (<50ms)
- Dashboards: Node Overview, Audio Intelligence, Telemetry Stream, System Integrity, AI Terminal, AI Cost Center, Trajectory Labs

### Critical Build Patterns

**CMS has two lockfiles.** The workspace uses the root `pnpm-lock.yaml`, but the CMS Dockerfiles install `apps/cms` standalone from `apps/cms/pnpm-lock.yaml`. Railway builds `apps/cms/Dockerfile` (set in `railway.json`); `Dockerfile.prod` is the goal once it builds (see the backlog). The standalone install uses that lockfile, where `apps/cms/package.json`'s own `pnpm.overrides` apply (pnpm warns that they're ignored in the workspace; keep them anyway). After changing cms dependencies or root security overrides, mirror the overrides and run `pnpm install --ignore-workspace --lockfile-only` in `apps/cms`. Standalone cms stays on React 18 (Strapi 5 peer).

**ClickHouse migrations are owner-triggered.** Nothing in `services/clickhouse` changes the schema at startup: the owner runs `migrate.sh status|adopt|apply` (versioned `V###__*.sql`, checksummed in `analytics.schema_migrations`). Every materialized view uses `DEFINER = mv_definer SQL SECURITY DEFINER`, so the write-only ingest user keeps working. The server is capped at 1.5 GB (`memory.xml`) inside a 2 GB container, on one pinned 26.8 LTS tag shared by `Dockerfile` and `compose.yml`. Backups go to an S3 bucket through `backup.sh`; the owner runbook is in `services/clickhouse/README.md`.

**Avra tokens are named once.** The Figma variables' WEB code syntax matches the CSS custom properties `packages/design-system` emits (`--panel`, `--state`, `--rule`, `--signal`, `--signal-subtle`, `--alert`, `--warning`, `--series-1..4`, `--chart-seq-*`, `--radius-card|control`, `--control-md`, `--motion-*`), and `@aazucena/ui` exposes them as Tailwind utilities (`bg-panel`, `bg-state`, `border-rule`, `rounded-control`, `h-control`, `micro-label`). Use those, not stock palette classes; the shadcn names (`--card`, `--muted`, `--ring`) are derived aliases.

**Chart colors come from `chartTheme`.** `@aazucena/visualizations` reads series, ramps, grid, axis and tooltip colors as CSS `var()` strings (`chartTheme`, `categorical`, `sequentialScale`, `chartTooltip` in `src/theme.ts`), so charts follow the vibe and mode with no redraw. Never tween a fill between two `var()` values: D3 interpolates the digits in the variable name, so set colors outright and transition only geometry. Continuous ramps are binned (`scaleQuantize` onto five steps) because variables can't be interpolated. A guard test (`visualizations-color.test.ts`) rejects literal colors, D3 schemes and stock Tailwind hues in the package. Apps that don't load `css-vars.css` import `@aazucena/visualizations/chart.css` (generated with `structure.css` by `ds:structure`); the portfolio gets the chart roles through `@aazucena/ui/globals.css` and generates the package's Tailwind classes through `@source` lines in `apps/portfolio/src/styles/globals.css` (a guard fails when an imported package with markup has none; before 2026-11-22 the visualizations package had none, so Journey chart controls had no styles). Figma mirrors this on the Analytics kit page: `ChartPanel`, `ChartControl`, `ChartExport`, `ChartTooltip`, `ChartLegendToggle`, `ChartSequentialLegend`, and the `color/chart/*` variables.

**Apps that render `@aazucena/ui` components must load its structural tokens.** Components read stacking, density and motion through `var()` (`z-(--z-modal)`, `duration-(--motion-base)`); an undefined variable makes the whole declaration invalid, so z-index falls back to `auto` and durations to 0. Storybook, analytics and the portfolio get the tokens from `css-vars.css` (the portfolio through `@aazucena/ui/globals.css`, which also loads Avra's palette; the homepage content is bound to the dark tokens by a `.dark` wrapper in `HomeLayout.astro`, so it stays dark whatever the site theme). `@aazucena/ui/structure.css` is a committed file for apps without `css-vars.css`, generated by `pnpm --filter @aazucena/design-system ds:structure` after changing `tokens/z-index.ts` or `tokens/instrument.ts` (a test fails when it is stale).

**Storybook docs pages theme through a container, not decorators.** Decorators never run on a standalone MDX page, so `.storybook/docs-container.tsx` applies the light/dark class and the vibe to every docs page and swaps the docs theme. MDX demos import real `@aazucena/ui` components inside an `sb-unstyled` wrapper; live token swatches come from `stories/design-tokens/_token-swatches.tsx`. A story file whose stories only work in one mode locks it with `globals: { theme: 'dark' }` on its meta; the docs container honours the lock on the docs page too (see `animation-particles.stories.tsx`).

**Accessibility is gated in three places.** Storybook runs axe on every interaction-test story with `a11y.test: 'error'`; `packages/design-system/src/__tests__/ui-token-usage.test.ts` fails on dimmed text (`opacity-*` or `text-foreground/50` on text; use `text-muted-foreground`), on a tint above 10% under signal or status text, and on `outline-none` with no focus style; `@aazucena/config/eslint/a11y.js` makes unnamed controls and missing `alt` lint errors in ui, forms and layouts. A custom widget gets a keyboard play test in its story. Audit and results: `docs/audits/2026-11-13-accessibility.md`.

**Storybook shows where the apps use each component.** Storybook is the general catalog; "Used in" on each component docs page lists the analytics and portfolio files that import it, and `Docs/Component Usage` indexes every module (used ones first, catalog-only collapsed). `.storybook/usage/scan.ts` reads the apps' imports from `@aazucena/ui`, `visualizations`, `layouts` and `forms` when Storybook starts and serves them as `virtual:component-usage` (plugin in `main.ts`), so the data can't go stale and nothing is committed. A page finds its module from `component`, then the title; gallery pages with several components (the charts) list every module their story file imports. Override with `parameters.usage: { module: 'ui/sonner' }` or hide with `{ show: false }`. Local copies of a component in an app don't count; only imports do.

**Retrieval tags every vector with its model.** intel-engine embeds through the `Embedder` interface (`app/services/embedder.py`); `EMBEDDER` picks `voyage` (the default) or `gateway` (Qwen through the Vercel AI Gateway), and a model wider than the `vector(1024)` column is refused, never migrated. Each `knowledge_items` row carries `embedding_model`, `visibility` and `url`, and search filters to the current model and to `public` rows on every HTTP route and in the brain (a guard test forbids `include_internal=True` in `app/`). Strapi content arrives through the portfolio's `GET /api/knowledge-export.json`, the one place that decides what a visitor can see; the sync never deletes on a failed fetch. Only the comparison gate (`services/intel-engine/scripts/retrieval_gate.py`, run on the owner's go) can justify setting `EMBEDDER=gateway`. Details and the cutover runbook: `services/intel-engine/README.md`.

**Rin's retrieval reports facts and flags claims.** `services/intel-engine/app/services/relevance.py` turns the retriever's distances into facts (close passages within `CLOSE_DISTANCE`, nearest distance, experts answered, nothing close) and never says whether the record fits the visitor's need. `services/intel-engine/app/core/keeper.py` holds the rules in code: the intent fields (`stated_purpose`, `candidate_purposes`), the answer rules, the fixed `/contact` line, and the truth check that lists unsupported quotes. The brain retries once with a rewritten query when nothing is close, asks when purposes diverge, and emits `purposes`, `flag` and `unchecked` events before `COMPLETED`; `apps/portfolio/src/pages/api/brain.ts` turns them into the data parts `data-purposes`, `data-flag` and `data-unchecked` (`keeper-parts.ts`). The rules go in a system message after the Hub prompt, so a Hub edit can't remove them. `CLOSE_DISTANCE=0.70` is provisional until the owner's Voyage calibration. Details: `docs/features/rin.md`.

**The websocket service does realtime only.** Connections need a short-lived HMAC token (`v1.<payload>.<signature>`, 300 s) that analytics issues at `GET /api/realtime/token` to a logged-in session; there is no anonymous mode. Clients `subscribe` to rooms (`visitors`, `health`, `ai`, `activity`), and `/emit` maps each event type to one room and delivers there only. `/emit` needs `x-internal-secret` (timing-safe compare) and caps the body at 65,536 bytes. Health is owned by intel-bridge, which polls the service's `/health` as `websocket`; the old heartbeat in `services/websocket` is removed (it ships with the held websocket deploy). The dashboard header shows the connection state through `RealtimeStatus` (`CONNECTING`, `OK LIVE`, `RECONNECTING`, `OFFLINE`); the client fetches a token before every connect (a 401 opens no transport), reconnects forever with 1 to 30 s backoff, and refreshes its token 60 s before expiry, timed from the token's `ttlMs` rather than the browser clock. Details and the owner runbook: `services/websocket/README.md`.

**Analytics runs on Avra.** `apps/analytics/src/styles/globals.css` imports `@aazucena/ui/globals.css`, and `packages/design-system/src/__tests__/analytics-token-usage.test.ts` fails on stock palette, glass, big radii and literal colours in any analytics `.tsx` file.

**Portfolio runs on Avra.** `apps/portfolio/src/styles/globals.css` imports `@aazucena/ui/globals.css`, and `packages/design-system/src/__tests__/portfolio-token-usage.test.ts` fails on stock palette, glass, big radii and literal colours in any portfolio `.astro`, `.tsx` or `.ts` file; `SCENE_EXEMPT` lists the two files whose colours are scene imagery. Fonts come from `lib/utils/fonts.ts` through `fontVariablesCss` (plain CSS in `BaseLayout`), never `define:vars`, whose variables never resolved and left the system font on the branch; `portfolio-fonts.test.ts` guards it. A visual check must confirm the computed `font-family` (Fira Sans, Fira Code), because a fallback font looks plausible.

**Portfolio headers and footer use `WatermarkBackground`.** A Figma frame that omits an existing decoration or content is not permission to remove it: ask the owner.

**Tailwind `@custom-variant` with a comma media list needs the block form** (`@custom-variant x { @media (a), (b) { @slot; } }`). The one-line shorthand drops comma media lists.

**intel-bridge owns health.** It checks every service on its `MONITORS` list (JSON in the environment; `services/intel-bridge/monitors.example.json`) every 5 minutes and reports each under a canonical id from `services/intel-bridge/service-ids.json`, mirrored in `apps/analytics/src/lib/service-ids.ts` (a test keeps them equal; old names map onto them for the status page). A failed check is DOWN, never skipped, so the status page shows a silent bridge as DOWN; ClickHouse reads DEGRADED while migrations are pending. Pulses need `X-Bridge-Secret`, and the bridge refuses to start in production without its secret, ingest target and monitors. Each FastAPI service (intel-bridge, intel-engine) commits a generated `openapi.json` checked by a test, and serves live docs only in development. Owner runbook: `services/intel-bridge/README.md`.

**Icons have one source.** `packages/icons` generates `apps/cms/src/icon-field/icon-manifest.json` (mynaui plus our custom icons) and `brand-manifest.json` (simple-icons) with `pnpm --filter @aazucena/icons manifest`; never hand-edit them. The CMS stores a bare name in `global::icon` (Strapi type `text`), refuses any other new value on save, and the portfolio draws it through `getIconComponent` / `getNavigationIcon`. Five guards keep the two sides together: fresh manifests, exact icon pins, previews equal to the resolver's component, `migrate-icons.js --check` for stored values, and CircleCI `icons_guard` (fails when an update removes a name). Renovate updates only the three icon packages, self-hosted from CircleCI. Runbook and details: `apps/cms/README.md`.

**Storybook visual tests run on Argos.** `argosVitestPlugin` in `apps/storybook/vitest.config.ts` screenshots every story the Vitest run renders. It uploads only when `CI` is set, using `ARGOS_TOKEN` (a CircleCI project env var, never committed); local runs write `apps/storybook/screenshots/` (gitignored). CI runs on main only, so the latest main build is the baseline and changes are reviewed after merge.

**CI runs on pull requests.** The owner turned on CircleCI's "Only build pull requests" setting (dashboard, not in the config), so `unit_tests` builds once per PR: `setup`, then `verify_commits` (commitlint from the merge base with main, which fetches main itself) and `test_unit` (tests, type-check, lint, no builds). The three service suites (`clickhouse_migrations`, `intel_bridge_tests`, `intel_engine_tests`) run there too and halt early when none of their listed paths changed since main (`skip_unless_changed`, fail open; a change to `.circleci/config.yml` or `scripts/ci/service-changed.sh` always runs them). Main runs `quality_gate`, which adds the builds, Storybook tests and `service_health_smoke`. `circleci-config.test.ts` pins this shape. Details: `docs/phase-5-testing.md`.

**Visitor reactions are signed, recorded and read in code.** Each brain answer carries a `reaction_token` (HMAC-SHA256 of the trajectory id with `REACTION_SECRET`; empty secret turns reactions off, 503 `REACTIONS_OFF`) that `/api/brain` writes as `data-trajectory`. The portfolio's `/api/reaction*` routes proxy to intel-engine's `/brain/reaction` and `/brain/reaction/confirm`; the stacking rules (a thumb replaces a thumb, five at most, 24 h window) live twice, in `apps/portfolio/src/components/assistant/reaction-state.ts` and `services/intel-engine/app/core/reactions.py`, and both must change together. The engine holds the current set in Postgres (`reaction_store.py`) and logs every change to ClickHouse `visitor_reactions_log` (V011, ingest type `visitor_reaction`, 90-day TTL); analytics turns it into the visitor score ("V" on Trajectories) and `GET /api/stats/reactions/top`. Rin's reading line and the emoji-only streak line are written by code (`app/core/reaction_reading.py`), not the model; the live rules `opensWithReading`, `emojiCount` and `isStreakLine` check them. Engine limits: 30 changes per minute per answer, 60 per hour per visitor, 600 per minute overall, 2 KB body. Per-IP limits are Vercel WAF rules, set by the owner. Details: `docs/features/rin.md#reactions`.

**The intel-engine brain streams and does not block.** `/brain/think` emits `token` events as the answer is written, and the truth check (`VALIDATE_OUTPUT`) runs in the background after `final_response`, so its step arrives a moment after the answer. Telemetry posts are background tasks too. Startup re-indexing (docs and Strapi) runs in the background, so the service answers `/health` at once, and `/health` reports `index` as `pending`, `running`, `done` or `failed`. Numbers: `docs/phase-5-testing.md`.

**Python services must `exec` their server.** A `CMD ["sh", "-c", "uvicorn ..."]` leaves `sh` as PID 1, and `sh` does not forward SIGTERM, so a stop waits for Docker's 10 s limit and ends in a kill (exit 137). Dockerfile commands for intel-bridge and intel-engine use `exec uvicorn`. `scripts/ci/service-health-smoke.sh` stops each container and fails on exit 137 or a stop at or over its budget.

**Security headers and the report-only CSP are pinned by `deploy-config.test.ts`.** Portfolio, analytics and Storybook send HSTS (2 years, `includeSubDomains`, no `preload`), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and a `Content-Security-Policy-Report-Only` whose `frame-ancestors` matches the frame option; the test fails if any app sends an enforced `Content-Security-Policy`. The portfolio reports violations to `/api/csp-report`, which forwards a summary (no query strings) to Sentry; analytics reports to Sentry's CSP endpoint when `NEXT_PUBLIC_SENTRY_DSN` is set at build; Storybook does not report. Switching to an enforced CSP is a deliberate change to that test. Runbook: backlog item "P2 merge runbook (owner)".

```typescript
// Vercel .npmrc — required for Babel dependency tracing
shamefully-hoist=true
public-hoist-pattern[]=*babel*

// React 19.2 polyfill — add to index.astro (React is now 19.3; removal tracked in the backlog)
if (typeof window !== 'undefined' && !window.suspendOnActiveViewTransition) {
  window.suspendOnActiveViewTransition = function() { return null; };
}

// CMS rendering
MarkdownRenderer  // for Strapi 'richtext' fields (string)
BlocksRenderer    // for Strapi 'blocks' fields (JSON array)

// Performance: SSR pages need
export const prerender = false  // maintenance.astro, 500.astro

// Lazy loading — must use client:only="react", NOT client:load or client:visible
// Reason: client:load/visible SSR the component → D3 reads width=0 on first mount
//         → charts render empty; client:only skips SSR so real DOM dimensions are
//         available immediately. All journey page components require client:only.
// Remove static imports for code-split modules; dynamic imports only
// Three.js: frameloop="demand", call invalidate() to request frames

// Tailwind dark-mode + scroll animations — avoid transition-all on themed elements
// transition-all animates every CSS property including color/background-color, causing
// a visible delay (~300ms) when the dark-mode class toggles. Scope to specific props:
//   nav scroll state → transition-[padding,box-shadow,backdrop-filter]
//   link hover state → transition-[box-shadow]
//   interactive tap  → transition-transform
```

---

## Package System (Phase 4)

All 16 packages are scaffolded and populated. **Portfolio app does not yet import from them** — integration is the remaining Phase 4 work.

**UI component pattern:**

```tsx
// CVA + React.forwardRef + 3 variants + cn() from @aazucena/utils
// Barrel: packages/ui/src/components/ui/index.ts (225+ entries)
```

**Forms pattern:**

```tsx
import { LoginForm } from '@aazucena/forms/templates'
const form = useForm({ ... } as any)  // validatorAdapter not in FormOptions type
onSubmit: async ({ value }: { value: any }) => { ... }
// Zod 4: .refine()/.superRefine() keep the ZodObject type, so .shape is available
```

---

## Code Patterns & Conventions

### File Naming

- React components: PascalCase (`Section.tsx`, `HeroSection.tsx`)
- Hooks: `use` prefix camelCase (`useModal.ts`)
- shadcn-style files in `packages/ui/src/components/ui` and `apps/analytics/src/components/ui`: kebab-case (`date-picker.tsx`)
- Utilities: camelCase (`formatDate.ts`)
- A guard test in `packages/config` (`structure.ts`) enforces the component, shadcn and hook rules; rules and allowlist in `docs/phase-5-testing.md`
- A test of one domain or element sits in a `__tests__/` beside that code. A global test, one that scans or checks a whole package or the repo, sits in that package's `src/__tests__/`.

### Component Structure

- Astro: `.astro` extension
- React: `.tsx` extension, default export, `ComponentNameProps` interface

### State Management

- React Context for cross-component state; custom hooks for encapsulation
- Avoid prop drilling — use contexts
- `capabilities.canUseHeavyAnimations` gates Three.js/PixiJS rendering

### Utilities (Phase 2 Pattern)

- Import from `~/lib/utils` (barrel via `index.ts`)
- Domain-specific files: `blog.ts`, `projects.ts`, `experiences.ts`, etc.
- Adding new: create domain file → export with JSDoc → add to `index.ts`

### @aazucena/forms Type Error Patterns

- Custom props conflicting with native HTML handlers → add to `Omit<>` list
- `React.useRef<T>()` without initial → use `React.useRef<T>(undefined)`
- `field.state.meta.errors` → render as `String(field.state.meta.errors[0])`
- Generic forwardRef components need wrapper function + cast pattern

---

## Important File Locations

### Configuration

- `apps/portfolio/astro.config.mjs` — Astro configuration
- `apps/portfolio/tailwind.config.mjs` — Tailwind
- `turbo.json` — Turborepo pipeline
- `.husky/pre-commit` — lint-staged hook

### Documentation

- `ROADMAP.md` — high-level roadmap + phase status
- `docs/architecture.md` — deep architecture reference (animation, CMS, packages)
- `docs/phase-*.md` — per-phase docs
- `docs/features/*.md` — feature planning docs
- `docs/incidents/README.md` — incident documentation standard (structure, severity threshold)
- `docs/incidents/YYYY-MM-DD-*/` — per-incident directories: `README.md` + `debug-log.md` + `post-incident.md`

### Portfolio Key Files

- `apps/portfolio/src/pages/index.astro` — entry point
- `apps/portfolio/src/pages/[slug].astro` — dynamic page router (73 lines)
- `apps/portfolio/src/templates/` — EditorialTemplate, LegalTemplate, LandingTemplate
- `apps/portfolio/src/config/site.ts` — centralized site config
- `apps/portfolio/src/components/animations/Section.tsx` — animation orchestrator (174 lines)
- `apps/portfolio/src/components/animations/contexts/` — PortfolioContext, AnimationContext, DataContext
- `apps/portfolio/src/lib/api/` — 25 Strapi API clients
- `apps/portfolio/src/lib/validators/` — 20+ Zod schemas
- `apps/portfolio/src/lib/transformers/` — 20+ data transformers
- `apps/portfolio/src/lib/utils/` — 15 modular utility files

### Storybook

- `apps/storybook/stories/components/` — 260 component stories
- `apps/storybook/stories/forms/` — 94 form stories (13 categories)
- `apps/storybook/stories/design-tokens/` — MDX token docs
- `apps/storybook/.env` — `CHROMATIC_PROJECT_TOKEN` configured

---

## Development Roadmap (Summary)

**Full details:** `ROADMAP.md`

**Phase names.** Three plans number their phases, so each has a prefix:

- **Phase N** (no prefix): the roadmap phases below.
- **R0–R5**: the Avra redesign, Part 2 (`docs/superpowers/plans/2026-11-12-avra-redesign-completion.md`). R4 is the analytics app, R5 the portfolio.
- **D0–D7**: Avra distribution outside this repo (`docs/features/avra-distribution.md`). D1 is cleanup and ui 0.3.0, D2 the design-system `var()` refactor.

| Phase                            | Status        | Key Achievement                               |
| -------------------------------- | ------------- | --------------------------------------------- |
| Phase 1 — Animations Refactoring | ✅ 2025-01-13 | Section.tsx 324→174 lines                     |
| Phase 1.5 — Code Quality         | ✅ 2025-12-03 | CVEs fixed, memory leaks patched              |
| Phase 0 — Infrastructure         | ✅ 2026-01-17 | Strapi + Railway + 15 pages                   |
| Phase 2 — Component Architecture | ✅ 2026-02-02 | Templates, flat structure                     |
| Phase 3 — Performance            | ✅ 2026-02-04 | 410KB → 105KB (74.3% reduction)               |
| Phase 4 — Developer Experience   | ✅ 2026-05-11 | 16 packages + 373+ stories + public Storybook |
| Phase 5 — Testing                | 🔥 current    | Vitest + Playwright                           |

---

## Tech Stack

| Layer     | Tech                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------- |
| Portfolio | Astro 7, React 19.3, Tailwind 4, GSAP, Three.js, PixiJS, Framer Motion                         |
| Analytics | Next.js 16, Redux Toolkit, TanStack Query v5, D3.js, Vercel AI SDK                             |
| CMS       | Strapi v5, PostgreSQL 16 + pgVector, Cloudinary, Redis                                         |
| Forms     | react-hook-form + Zod, TanStack Form                                                           |
| Testing   | Vitest (13 workspaces), pytest (Python services), Playwright (P4a: portfolio 52, analytics 19) |
| DX        | Storybook, Chromatic, Husky, lint-staged, Turborepo                                            |
| AI/ML     | LangChain, LangGraph, LangSmith, Claude 3.5 Sonnet, pgVector                                   |
| Deploy    | Vercel (frontend), Railway (CMS), CircleCI (CI)                                                |

---

## Git & Deployment

**Current Branch:** `phase-5/next-release` (Phase 5 testing + analytics UI redesign + features + maintenance)
**CI/CD:** CircleCI — pull requests run tests, type-check, lint and commitlint (`unit_tests`); main runs `quality_gate` (builds, Storybook tests, container health smoke); Railway handles Docker builds
**Frontend:** Vercel (auto-deploy from GitHub). Previews are off for `phase-5/next-release` to save build cost, through `git.deploymentEnabled` in the `vercel.json` of portfolio, analytics and storybook; delete that rule from all three to get previews back. `main` still deploys. `renovate/*` branches get no previews either, so Renovate's automerge waits on CircleCI's `icons_guard`, not on a green Vercel status.
**Backend:** Railway

### Commits

Commit by separate concern: one commit per logical change, even when several changes are pending together. A `.gitignore` tweak and a CI config change are two commits, not one. Stage files explicitly (`git add <path>`) rather than `git add -A` so unrelated changes don't ride along.

### Versioning

`@aazucena/*` packages are versioned with Changesets (first release 0.1.0, 2026-11-11). A change to a package that Storybook documents needs a changeset: `pnpm changeset`, pick the packages and bump, write a one-line summary. To cut a release on main, run `GITHUB_TOKEN=$(gh auth token) pnpm version-packages`; it bumps versions, writes each package's `CHANGELOG.md`, and Storybook's Docs/Changelog page renders the ui and design-system logs. The toolbar badge shows the `@aazucena/ui` version (`apps/storybook/.storybook/version.ts`). `CHANGELOG.md` at the root is regenerated by `pnpm version-packages`, or any time with `pnpm changelog`, not on each commit. Packages are not published to npm.

Storybook's version switcher (`storybook-addon-semantic-version`) reads `apps/storybook/public/root/versions.json` and links to `/storybooks/<version>/`, which `apps/storybook/vercel.json` rewrites. At each release:

1. Add the new version to the top of `versions.json`.
2. Point the old version's rewrite at the immutable URL of the last avra deployment that served it (Vercel dashboard → avra → Deployments), and add `/storybooks/<new>/:path*` → `/:path*` for the current one.
3. Check that `/storybooks/<old>/` loads on avra.aazucena.com. Vercel Deployment Protection covers `*.vercel.app` deployment URLs by default; if the proxied page returns 401, relax protection for the avra project.

### Authorship

No AI-attributed authoring anywhere in the repo. AI assistants (Claude, Gemini, etc.) must not add:

- `Co-Authored-By:` trailers for AI models in commit messages
- "Generated with Claude Code" / "🤖 Generated with ..." lines in PR descriptions
- AI author credits, bylines, or "written by AI" notes in code comments, docs, or changelogs

---

## Workflow Tips

### Before Starting Work

1. Check `ROADMAP.md` for current priorities
2. Check `docs/architecture.md` for architecture deep-dives
3. Check `docs/phase-*.md` for the relevant phase

### Working with Animations

1. `Section.tsx` is the orchestrator (174 lines) — don't add more logic here
2. Use PortfolioContext / AnimationContext / DataContext via hooks
3. Test all 8 sections after changes; verify atmospheric layer transitions

### Working with Page Templates

1. Router (`[slug].astro`) = routing + SEO only; templates = presentation only
2. Adding templates: `PageTemplateEnum` → `[Name]Template.astro` → `templates/index.ts` → router conditional

### Working with Packages

1. Type-check with `pnpm tsc --noEmit` (faster than Storybook build)
2. Storybook stories in `apps/storybook/stories/` — Gold Standard: JSDoc + autodocs + argTypes with table.category
3. Export name matches filename PascalCase (`datepicker.tsx` → `Datepicker`)
4. `pnpm format` has a pre-existing analytics app failure — format UI/forms files directly

### Monorepo

- Always use `pnpm` (never npm/yarn)
- `pnpm dev --filter *portfolio*` — workspace filter
- `turbo build --force` — bypass Turbo cache

---

## Current Status

**Last Updated:** 2026-12-12

### Completed ✅

- Phases 0→3 (Infrastructure, Animations, Components, Performance)
- AZUCENA_LYTICS v1 (all 5 phases: ingestion, AI observability, external data, advanced features, hardening)
- **Phase 4:** Developer Experience — 16 packages + 373+ Storybook stories + public Storybook hosting + portfolio/CMS upgrades
- **Avra redesign R0–R5** (2026-11): tokens, ui pass, Figma kits and app frames, charts on `chartTheme`, analytics (R4, 2026-11-20) and portfolio (R5, 2026-11-27) on Avra. Before merging to main, check one Vercel preview (backlog).

### In Progress 🔥

- **Phase 5:** Testing & Quality
  - 🟡 Vitest: set up in 13 workspaces (config 307 tests, api 201, design-system 188, cms 142, portfolio 441, analytics 153, utils 47, icons 35, visualizations 6, hooks 4, forms 3, plus websocket) and pytest in intel-bridge (87) and intel-engine (392, 58 skipped without a database); mostly guard tests; the 70–80% coverage target for hooks and utilities is not measured yet, and `ui` has no unit tests
  - ✅ P2 (CI and existing suites) built 2026-12-06: `unit_tests` runs on pull requests only (tests, type-check, lint, commitlint, and the service suites, which skip when their paths are unchanged); main runs `quality_gate`, which adds the builds and the container health smoke. Merge steps: [backlog](./next-release-backlog.md) item "P2 merge runbook (owner)"
  - ✅ P3 (AI tests) built 2026-12-07: fake-model route tests, offline retrieval and red-team checks, API guards, and the owner-run `ai:live`; the owner builds the retrieval vectors and runs `ai:live` once ([backlog](./next-release-backlog.md) item "P3 AI tests (owner runbook, 2026-12-07)"); P4a (Playwright) is built, see below
  - 🟡 Storybook interaction tests: 60 story files, axe at `error`
  - 🟡 Playwright E2E: P4a built 2026-12-13 (portfolio 52 tests, analytics 19, Chromium, shared fixtures in `@aazucena/config/playwright`; run `pnpm turbo e2e --filter=<app>`; CI runs both on main); analytics passed 19 of 19 in a local CI-style run; the portfolio suite passed 52 of 52 in a full local run on 2026-12-14 (2.6 min, 1 worker, other dev servers stopped); P4b (responsive, wcag-manual, seo, links, resilience, performance, headers, Argos visual) is next
- **Avra distribution P1** (cleanup and ui 0.3.0): 2 of 8 tasks done (declared dependencies, `tw-animate-css`); the legacy-variant removal, registry prep and release notes are next
