---
name: bad-script
description: Use when proving the guard catches a pnpm script that is not at the root
---

# Bad script

Run `pnpm e2e`, `pnpm --filter portfolio e2e`, `pnpm turbo e2e` and `pnpm --filter portfolio nope`.
Also see `apps/portfolio/e2e/support/foo`.
