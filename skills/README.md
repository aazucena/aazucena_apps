# Agent skills

Tool-neutral skills for AI coding assistants. Each is a folder `skills/<name>/SKILL.md` in the open [Agent Skills](https://agentskills.io) format: a short file with the steps for one kind of task, linking to the source docs (`docs/CONTEXT.md` stays the single source of facts). Every skill has an `## Edge cases` section: the inputs and conditions that bite in that domain, one line each.

`pnpm skills:sync` copies each `skills/<name>/` into the folders below, replacing only folders with the same name; other skills there stay. `pnpm skills:sync --check` exits 1 when a copy is stale. The copies are gitignored; `skills/` is the source. A guard test (`packages/config/src/__tests__/skills.test.ts`) checks the frontmatter, the edge cases and that every path and `pnpm` script a skill cites exists.

## Sync targets

| Tool                     | Folder           | Official doc                                                                                                                 |
| ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Claude Code              | `.claude/skills` | https://code.claude.com/docs/en/skills                                                                                       |
| Codex CLI and Gemini CLI | `.agents/skills` | https://developers.openai.com/codex/skills (Codex), https://geminicli.com/docs/cli/skills/ (Gemini: ".agents/skills/ alias") |

The Codex page redirects (308) to learn.chatgpt.com/docs/build-skills, and the openai/codex repo docs link to it. Codex reads `.agents/skills` from the working directory up to the repo root. Gemini CLI reads `.gemini/skills/` and the `.agents/skills/` alias, so one folder serves both and `.gemini/skills` is not synced.

## Catalog

| Group       | Skill                         | Covers                                                                                                                                                 | Status  |
| ----------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| Testing     | `e2e-testing`                 | Playwright specs, fixtures, ports, fake Strapi, mocking Rin, axe gate, MCP walk-first, mutation proof                                                  | written |
| Testing     | `unit-testing`                | Vitest and pytest layout, TS rules, `make<Thing>` helpers, network guard, counts in docs                                                               | planned |
| Testing     | `ai-testing`                  | fake models, offline retrieval, red-team cases, live rules; `ai:live` never in CI                                                                      | planned |
| Testing     | `storybook-interaction-tests` | play tests, axe at `error`, the interaction-tests list, local fixtures, no CDN                                                                         | planned |
| Testing     | `content-validation-testing`  | CMS content, JSON fixtures and API payloads parsed through the app's own Zod validators; the CMS contract test; fake Strapi fixtures                   | planned |
| Testing     | `security-testing`            | offline red-team, API guards and error codes, auth on routes, secret scan, security headers and CSP tests                                              | planned |
| Testing     | `edge-cases`                  | finding the edge cases of a change before it is built or reviewed: pick the five most likely to bite, name the expected behavior, pin each with a test | planned |
| Testing     | `qa-checklist`                | the check before a change is handed to the owner: tests, type-check and lint with output, guards, mutation proofs, UI against Figma, docs, commits     | planned |
| Testing     | `tdd`                         | this repo's red, green, mutation-proof loop                                                                                                            | planned |
| Building    | `ui-component`                | CVA + `forwardRef`, Avra tokens, every variation with story and play test, Figma component, changeset, registry, token guard                           | planned |
| Building    | `python-services`             | `.venv-tests` only, `openapi.json`, fakes, pgvector DB tests, `exec uvicorn`, one Docker service at a time                                             | planned |
| Building    | `clickhouse-migrations`       | `V###` files, grants, `mv_definer`, owner applies with `migrate.sh`, migration tests                                                                   | planned |
| Building    | `cms-strapi`                  | two lockfiles and mirrored overrides, generated icon manifests, slug and testimonial rules, contract test                                              | planned |
| Building    | `propose-compatible-service`  | a proposal checklist for a new `services/*` service: Dockerfile with `exec`, `/health`, monitors, `openapi.json`, CI, health smoke, Railway, secrets   | planned |
| Building    | `propose-new-app`             | a proposal checklist for a new `apps/*` app: Avra tokens, headers and CSP, preview rule, env-example test, Storybook usage scan, CI and turbo          | planned |
| Building    | `propose-new-ecosystem-node`  | a proposal for one ecosystem node: its single domain, the language and why, the shared intelligence layer, subdomain, the "core stack first" gate      | planned |
| Conventions | `commits`                     | emoji-first, one concern, explicit `git add`, under 100 characters, no AI attribution, never `--no-verify`                                             | planned |
| Conventions | `writing-style`               | the rules in `docs/anti-ai-writing-style.md` for docs, PRs, UI copy and reports                                                                        | planned |
| Conventions | `docs-sync`                   | CONTEXT.md as source of truth; which status lines and counts to update                                                                                 | planned |
| Conventions | `local-machine`               | `--concurrency=2`, no Astro/Next/Storybook builds, one workspace and one Docker service at a time, never touch `aazucena-*` containers                 | planned |
| Rin         | `rin-keeper`                  | no pronouns, speaks as I/me, keeper rules in code, facts not verdicts, reaction rules in two places, live rules                                        | planned |
| Rin         | `owner-runbook`               | writing a batched owner runbook entry (pre-merge, merge, post-merge, env vars, checks)                                                                 | planned |

The `propose-*` skills write a proposal (a design doc for the owner), never the code. Planned skills come in the testing toolkit plan and the repo skills plan, after Phase 5.
