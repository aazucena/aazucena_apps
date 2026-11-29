import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getExperiences, getProjects, setStrapiConfig } from "@aazucena/api";

// getProjects and getExperiences keep Strapi replies in a 5-minute in-process
// cache; { fresh: true } must skip it so the knowledge export sees edits at once.
const fetchMock = vi.fn(
  async () =>
    new Response(JSON.stringify({ data: [], meta: {} }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
);

beforeEach(() => {
  globalThis[Symbol.for("aazucena.strapi.fetch_cache") as never] =
    undefined as never;
  setStrapiConfig({ url: "https://cms.test", token: "t" });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockClear();
});

const cacheModes = () =>
  fetchMock.mock.calls.map(
    (call) => ((call as unknown[])[1] as RequestInit | undefined)?.cache,
  );

describe("fresh Strapi reads", () => {
  it("projects: the default reads the cache, fresh goes to the network", async () => {
    await getProjects("listed");
    await getProjects("listed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await getProjects("listed", { fresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cacheModes()).toEqual(["force-cache", "no-store"]);
  });

  it("experiences: the default reads the cache, fresh goes to the network", async () => {
    await getExperiences();
    await getExperiences();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await getExperiences({ fresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cacheModes()).toEqual(["force-cache", "no-store"]);
  });
});
