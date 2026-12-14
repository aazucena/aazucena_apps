import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { E2E_ENV } from "../support/env";

const EXAMPLE = fileURLToPath(new URL("../../.env.example", import.meta.url));

/** Keys listed in `.env.example` (commented lines are ignored). */
const exampleKeys = readFileSync(EXAMPLE, "utf8")
  .split("\n")
  .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
  .filter((key): key is string => key !== undefined);

describe("E2E dev server environment", () => {
  it("reads keys from .env.example", () => {
    expect(exampleKeys.length).toBeGreaterThan(10);
  });

  it.each(exampleKeys)(
    "%s is pinned, so a local .env cannot leak in",
    (key) => {
      expect(Object.keys(E2E_ENV)).toContain(key);
    },
  );

  it("pins no secret to a real-looking value", () => {
    const secrets = Object.entries(E2E_ENV).filter(([key]) =>
      /KEY|SECRET|TOKEN|PASSWORD|DSN|AUTH/.test(key),
    );
    // A pattern that matches nothing would pass this test without checking anything.
    expect(secrets.length).toBeGreaterThan(5);
    for (const [key, value] of secrets) {
      expect(["", "e2e"], key).toContain(value);
    }
  });
});
