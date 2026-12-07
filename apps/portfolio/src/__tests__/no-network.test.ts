import { describe, expect, it } from "vitest";

describe("network guard", () => {
  it("rejects a real host", async () => {
    await expect(async () => fetch("https://example.com")).rejects.toThrow(
      "tests never touch the network: https://example.com",
    );
  });

  it("does not block a .test host with the guard", async () => {
    let error: unknown;
    try {
      await fetch("http://engine.test/x");
    } catch (e) {
      error = e;
    }
    expect(String((error as Error | undefined)?.message ?? "")).not.toContain(
      "tests never touch the network",
    );
  });
});
