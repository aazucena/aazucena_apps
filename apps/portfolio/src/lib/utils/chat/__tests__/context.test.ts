import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@aazucena/api", () => ({}));

import { fetchRagContext } from "../context";
import { buildSystemPrompt } from "../prompt";

const stubEngine = (results: unknown[]) =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results }) }),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchRagContext", () => {
  it("formats each result with its title and link", async () => {
    vi.stubEnv("INTEL_ENGINE_URL", "http://engine.test");
    stubEngine([
      {
        title: "Atlas",
        url: "/projects/atlas",
        source: "cms/projects/atlas",
        content: "A mapping tool.",
      },
    ]);
    expect(await fetchRagContext("atlas")).toBe(
      "SOURCE: Atlas (/projects/atlas)\nA mapping tool.",
    );
  });

  it("falls back to the source path without a title or url", async () => {
    vi.stubEnv("INTEL_ENGINE_URL", "http://engine.test");
    stubEngine([
      { source: "docs/old.md", content: "Old row." },
      { title: "Atlas", source: "cms/projects/atlas", content: "No url." },
    ]);
    expect(await fetchRagContext("x")).toBe(
      "SOURCE: docs/old.md\nOld row.\n\nSOURCE: cms/projects/atlas\nNo url.",
    );
  });

  it("returns an empty string when the engine fails", async () => {
    vi.stubEnv("INTEL_ENGINE_URL", "http://engine.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await fetchRagContext("x")).toBe("");
  });
});

describe("buildSystemPrompt", () => {
  it("puts the citation rule in the system prompt", () => {
    const prompt = buildSystemPrompt(
      {} as never,
      {} as never,
      [] as never,
      [] as never,
      [] as never,
      { services: [] } as never,
      "/",
    );
    expect(prompt).toContain(
      "When you use a fact from a SOURCE block or from a page summary above, name it and link it in markdown, e.g. [Atlas](/projects/atlas). If neither covers the question, say you don't know and point to [/contact](/contact). Never invent a source or a link.",
    );
  });

  it("names a cited source on the current page without linking it", () => {
    const prompt = buildSystemPrompt(
      {} as never,
      {} as never,
      [] as never,
      [] as never,
      [] as never,
      { services: [] } as never,
      "/projects/atlas",
    );
    expect(prompt).toContain(
      "- Never link to the page the visitor is already on (current pathname: /projects/atlas), unless it is the source of the fact you are citing; then name it without a link",
    );
    expect(prompt).toContain("Never invent a source or a link.");
  });
});
