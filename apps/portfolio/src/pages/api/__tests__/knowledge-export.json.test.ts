import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  DEFAULT_SERVICES: {
    services: [
      {
        id: 0,
        title: "Default service",
        shortDescription: "s",
        description: "d",
        features: [],
      },
    ],
  },
  DEFAULT_ABOUT: { tagline: "Default", descriptions: [], highlights: [] },
  getProjects: vi.fn(async () => [
    {
      id: 1,
      slug: "atlas",
      title: "Atlas",
      shortDescription: "s",
      description: "d",
      techStack: [],
    },
  ]),
  getPosts: vi.fn(async () => []),
  getServices: vi.fn(async () => ({ services: [] })),
  getExperiences: vi.fn(async () => []),
  getAbout: vi.fn(async () => null),
}));
vi.mock("@aazucena/api", () => api);

import { GET } from "../knowledge-export.json";

const call = (key?: string) =>
  GET({
    request: new Request("http://localhost/api/knowledge-export.json", {
      headers: key ? { "X-API-Key": key } : {},
    }),
  } as never);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("GET /api/knowledge-export.json", () => {
  it("answers 503 when the key is not configured", async () => {
    vi.stubEnv("INTEL_ENGINE_API_KEY", "");
    const res = await call("anything");
    expect(res.status).toBe(503);
    expect(await res.text()).toContain("knowledge export is not configured");
    expect(api.getProjects).not.toHaveBeenCalled();
  });

  it("answers 401 without the right key", async () => {
    vi.stubEnv("INTEL_ENGINE_API_KEY", "secret");
    expect((await call()).status).toBe(401);
    expect((await call("wrong")).status).toBe(401);
    expect((await call("secret-but-longer")).status).toBe(401);
  });

  it("returns entries from the site selectors with the right key", async () => {
    vi.stubEnv("INTEL_ENGINE_API_KEY", "secret");
    const res = await call("secret");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    // The in-process Strapi cache could hold a project hidden minutes ago.
    expect(api.getProjects).toHaveBeenCalledWith("listed", { fresh: true });
    expect(api.getExperiences).toHaveBeenCalledWith({ fresh: true });
    const body = await res.json();
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].url).toBe("/projects/atlas");
  });

  it("leaves out services and about when the CMS is down and the defaults come back", async () => {
    vi.stubEnv("INTEL_ENGINE_API_KEY", "secret");
    api.getServices.mockResolvedValueOnce(api.DEFAULT_SERVICES as never);
    api.getAbout.mockResolvedValueOnce(api.DEFAULT_ABOUT as never);
    const body = await (await call("secret")).json();
    const types = body.entries.map(
      (e: { source_type: string }) => e.source_type,
    );
    expect(types).not.toContain("service");
    expect(types).not.toContain("about");
    expect(types).toContain("project");
  });

  it("exports services and about from the CMS", async () => {
    vi.stubEnv("INTEL_ENGINE_API_KEY", "secret");
    api.getServices.mockResolvedValueOnce({
      services: [
        {
          id: 7,
          title: "Real service",
          shortDescription: "s",
          description: "d",
          features: [],
        },
      ],
    } as never);
    api.getAbout.mockResolvedValueOnce({
      tagline: "Real",
      descriptions: [],
      highlights: [],
    } as never);
    const body = await (await call("secret")).json();
    const types = body.entries.map(
      (e: { source_type: string }) => e.source_type,
    );
    expect(types).toEqual(["project", "service", "about"]);
  });
});
