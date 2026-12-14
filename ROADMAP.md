# Portfolio Development Roadmap

## ⚡ Current Priority: Phase 5 — Testing & Quality

See **[CHANGELOG.md](./CHANGELOG.md)** for a full history of completed milestones.

---

## 🎯 Quick Navigation

- **[Documentation Hub](./docs/README.md)** — Full project documentation
- **[Phase 5: Testing & Quality](./docs/phase-5-testing.md)** 🔥
- **[Architecture Deep-Dive](./docs/architecture.md)**
- **[CHANGELOG](./CHANGELOG.md)** — What shipped and when

---

## 📋 Development Phases

### Phase 1 — Animations Refactoring ✅ (2025-01-13)

**[Full doc →](./docs/phase-1-animations-refactoring.md)**

- Reduced `Section.tsx` 324 → 174 lines (46%)
- Extracted: `AtmosphericOverlays`, `DynamicBackground`, `AnimationCanvas`, `SectionContent`, `UIOverlays`
- Centralized state: `PortfolioContext`, `AnimationContext`

---

### Phase 1.5 — Code Quality & Security ✅ (2025-12-03)

**[Full doc →](./docs/phase-1.5-code-quality-security.md)**

- Eliminated 2 critical happy-dom CVEs
- Fixed scroll handler memory leak, hook deps, GSAP cleanup
- Quality score: 7.5/10 → 8.5-9.0/10

---

### Phase 0 — Infrastructure & Architecture ✅ (2026-01-17)

**[Full doc →](./docs/phase-0-infrastructure.md)**

- Strapi v5 + PostgreSQL 16 + pgVector + Docker Compose
- 15 pages, 24 API clients, Footer, RSS, Sitemap, 500 error page
- Vercel (frontend) + Railway (CMS) deployment pipeline

---

### Phase 2 — Component Architecture ✅ (2026-02-02)

**[Full doc →](./docs/phase-2-component-architecture.md)**

- Template system (Editorial, Legal, Landing)
- 15 specialized utility modules, 6 common components
- Scene directory flattened (depth 3 → 2), all 8 sections < 120 lines
- CMS-driven navigation + footer via `strapi-plugin-navigation`

---

### Phase 3 — Performance Optimization ✅ (2026-02-04)

**[Full doc →](./docs/phase-3-performance.md)**

- **74.3% bundle reduction** — 410KB → 105KB gzipped (target was 63%)
- Lazy loading: `AnimationCanvas` (-302KB), modals, atmospheric layers
- Three.js `frameloop='demand'`; Time to Interactive: 5-6s → 1.5-2s

---

### Phase 4 — Developer Experience ✅ (2026-05-11)

**[Full doc →](./docs/phase-4-developer-experience.md)**

- ✅ 16 specialized packages (`@aazucena/*`) — scaffolded and integrated into `apps/portfolio/`
- ✅ 373+ Storybook stories (260 component, 94 form, MDX docs) — publicly hosted
- ✅ Design system: 7 tokens, 18 themes, 34 platform integrations
- ✅ 94 form templates + 48 Zod schemas (`@aazucena/forms`)
- ✅ TypeScript strict mode (all apps) + Git hooks (Husky + lint-staged)
- ✅ CI: `type_check_packages`, `type_check_apps`, `build_storybook`, `test_storybook` all green
- ✅ Portfolio & CMS version upgrades complete
- ✅ Public Storybook hosting live
- ⏳ Chromatic — deferred (requires paid plan)
- ✅ Figma Design System — Avra kits and app frames (2026-11, with the Avra redesign)

---

### Phase 5 — Testing & Quality 🔥 (current)

**[Full doc →](./docs/phase-5-testing.md)** · **[Release backlog →](./docs/next-release-backlog.md)**

Branch `phase-5/next-release` also carries the analytics UI redesign, new features, and maintenance. Avra redesign R4 is done (2026-11-20): every analytics page uses the Avra tokens and a test guards it.

Avra redesign R5 (portfolio) is done (2026-11-27): reviewed, the owner-approved restores landed, and the accessibility leftovers are fixed. Before merging to main, check one Vercel preview ([backlog](./docs/next-release-backlog.md)). Avra distribution P1 (cleanup and ui 0.3.0) has 2 of 8 tasks done (declared dependencies, `tw-animate-css`).

Status (2026-12-12):

- 🟡 Vitest: set up in 13 workspaces (config 307 tests, api 201, design-system 188, cms 142, portfolio 441, analytics 153, utils 47, icons 35, visualizations 6, hooks 4, forms 3, plus websocket) and pytest in intel-bridge (87) and intel-engine (392, 58 skipped without a database); mostly guard tests; the 70–80% coverage target for hooks and utilities is not measured yet, and `ui` has no unit tests
- ✅ P2 (CI and existing suites) built 2026-12-06: `unit_tests` runs on pull requests only (tests, type-check, lint, commitlint, and the service suites, which skip when their paths are unchanged); main runs `quality_gate`, which adds the builds and the container health smoke. Merge steps: [backlog](./docs/next-release-backlog.md) item "P2 merge runbook (owner)"
- ✅ P3 (AI tests) built 2026-12-07: fake-model route tests, offline retrieval and red-team checks, API guards, and the owner-run `ai:live`; the owner builds the retrieval vectors and runs `ai:live` once ([backlog](./docs/next-release-backlog.md) item "P3 AI tests (owner runbook, 2026-12-07)"); P4a (Playwright) is built, see below
- 🟡 Storybook interaction tests: 60 story files, axe at `error`
- 🟡 Playwright E2E: P4a built 2026-12-13 (portfolio 52 tests, analytics 19, Chromium, shared fixtures in `@aazucena/config/playwright`; run `pnpm turbo e2e --filter=<app>`; CI runs both on main); analytics passed 19 of 19 in a local CI-style run; the portfolio suite passed 52 of 52 in a full local run on 2026-12-14 (2.6 min, 1 worker, other dev servers stopped); P4b (responsive, wcag-manual, seo, links, resilience, performance, headers, Argos visual) is next
- Visual regression runs on Argos (Storybook, CI on main); Chromatic stays deferred

---

## 🎵 Feature Implementations

| Feature                                              | Timeline      | Docs                                                          |
| ---------------------------------------------------- | ------------- | ------------------------------------------------------------- |
| AZUCENA_LYTICS v1                                    | ✅ 2026-02-04 | [docs →](./docs/features/azucena-lytics-plan.md)              |
| AI-Powered Forms                                     | Post-Phase 5  | [docs →](./docs/features/ai-forms.md)                         |
| Vercel AI SDK Integration                            | Post-Phase 5  | [docs →](./docs/features/ai-forms.md)                         |
| Music Player                                         | Post-Phase 5  | [docs →](./docs/features/music-player.md)                     |
| Strudel.cc Live Coding                               | Post-Phase 5  | [docs →](./docs/features/strudel-integration.md)              |
| Machine Learning Features                            | Post-Phase 5  | [docs →](./docs/features/machine-learning.md)                 |
| Strapi Plugin Icons v2.0                             | Post-Phase 5  | [docs →](./docs/features/strapi-plugin-icons-field/README.md) |
| Logging & Monitoring                                 | Post-Phase 5  | [docs →](./docs/features/logging-monitoring.md)               |
| Payments (Stripe + Ko-fi)                            | Post-Phase 5  | [docs →](./docs/features/payments.md)                         |
| Analytics Visual Identity                            | Next release  | [docs →](./docs/features/analytics-visual-identity.md)        |
| Avra Distribution (registry, theme CSS, llms, skill) | After Phase 4 | [docs →](./docs/features/avra-distribution.md)                |

---

## 🏛️ Ecosystem Expansion: The Utilitarian Nodes

**[Full overview →](./docs/ecosystem/README.md)** — contingent on 100% core stack polish.

| Node             | Domain                 | Purpose                                      |
| ---------------- | ---------------------- | -------------------------------------------- |
| AAZUCENA_SONA    | `cv.aazucena.com`      | Recruitment re-ranking + dossier generation  |
| AAZUCENA_LEDGE   | `wiki.aazucena.com`    | Public engineering wiki                      |
| AAZUCENA_DAR     | `radar.aazucena.com`   | GitHub-integrated roadmap + issue voting     |
| AAZUCENA_DIO     | `studio.aazucena.com`  | Live-coding studio + data-modulated radio    |
| AAZUCENA_SIM     | `play.aazucena.com`    | Playable technical mission with agentic NPCs |
| AAZUCENA_CLE     | `cli.aazucena.com`     | CLI-first RAG terminal for digital twin      |
| AAZUCENA_SCHOLAR | `scholar.aazucena.com` | HCI + Recommender Systems research hub       |

---

## ⏱️ Execution Timeline

```
Phase 1  (Animations)       →  9-11 days  ✅
Phase 1.5 (Code Quality)    →  0.5-1 day  ✅
Phase 0  (Infrastructure)   → 16-20 days  ✅
Phase 2  (Components)       →  6-8 days   ✅
Phase 3  (Performance)      →  4-6 days   ✅
Phase 4  (Developer XP)     → 19-21 days  ✅
Phase 5  (Testing)          →  5-8 days   🔥 P1–P3 done, P4–P5 open
Features (as needed)        →  3-40 days each
```

**Total core phases:** ~61-75 days

---

## 📊 Success Metrics

| Area                     | Target                              |
| ------------------------ | ----------------------------------- |
| Bundle size              | < 150KB gzipped ✅ (105KB achieved) |
| Time to Interactive      | < 3.5s ✅ (1.5-2s achieved)         |
| Lighthouse               | 90+                                 |
| Unit test coverage       | 70-80%                              |
| Critical user flows      | 100% E2E                            |
| AI intent classification | > 95% accuracy                      |
| AI response latency      | < 2s                                |

---

## 🎯 Why This Order?

- **Phase 1 first** — clean animation foundation before infrastructure complexity
- **Phase 1.5 before Phase 0** — eliminate CVEs and memory leaks before Docker/CMS adds surface area
- **Performance after architecture** — measure accurately once structure is stable
- **Testing last** — test after all components are refactored and packages are integrated

---

**Last Updated:** 2026-12-12 | **Next Milestone:** Phase 5 (Testing) on `phase-5/next-release`
