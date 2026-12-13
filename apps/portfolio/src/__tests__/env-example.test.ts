import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  envVarsDeclared,
  envVarsRead,
  undeclaredEnvVars,
} from "@aazucena/config/env-usage";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// Read at build time: the source tree plus the root config files.
const scanned = [
  resolve(appRoot, "src"),
  resolve(appRoot, "astro.config.mjs"),
  resolve(appRoot, "sentry.client.config.ts"),
  resolve(appRoot, "sentry.server.config.ts"),
  resolve(appRoot, "tailwind.config.ts"),
];
const declared = envVarsDeclared(resolve(appRoot, ".env.example"));

// Names read in code that .env.example leaves out on purpose (beyond the shared
// platform allowlist in @aazucena/config/env-usage).
// E2E: set only by the Playwright dev server (e2e/support/env.ts) to turn the dev toolbar off.
const ALLOWED: string[] = ["E2E"];

describe("apps/portfolio .env.example", () => {
  it("every env var the app reads is in .env.example", () => {
    const missing = undeclaredEnvVars(envVarsRead(scanned), declared, ALLOWED);
    expect(missing).toEqual([]);
  });

  it("the check fails when a declared name is removed", () => {
    const read = envVarsRead(scanned);
    expect(read.has("STRAPI_URL")).toBe(true);
    const trimmed = new Set(declared);
    trimmed.delete("STRAPI_URL");
    expect(undeclaredEnvVars(read, trimmed, ALLOWED)).toContain("STRAPI_URL");
  });
});
