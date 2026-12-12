import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.INTEL_ENGINE_URL = "http://engine.test";
  process.env.INTEL_ENGINE_API_KEY = "test-key";
  process.env.ANALYTICS_URL = "http://analytics.test";
});

import { POST } from "../reaction";
import { POST as CONFIRM } from "../reaction/confirm";
import { GET as TOP } from "../reaction/top";

const good = {
  trajectoryId: "traj_1",
  reactionToken: "123.abc",
  visitorId: "v-1",
  emoji: "🤔",
  action: "add",
};

const req = (body: unknown, headers: Record<string, string> = {}) =>
  ({
    request: new Request("http://localhost/api/reaction", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  }) as never;

const engineReply = (status: number, body: unknown, headers = {}) =>
  vi
    .mocked(fetch)
    .mockResolvedValue(new Response(JSON.stringify(body), { status, headers }));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/reaction", () => {
  it("forwards an add with the key header and snake_case body", async () => {
    engineReply(200, { emojis: ["🤔"], visitor_score: null });
    const res = await POST(req(good));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ emojis: ["🤔"], visitor_score: null });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("http://engine.test/brain/reaction");
    expect((init!.headers as Record<string, string>)["X-API-Key"]).toBe(
      "test-key",
    );
    expect(JSON.parse(String(init!.body))).toEqual({
      trajectory_id: "traj_1",
      reaction_token: "123.abc",
      visitor_id: "v-1",
      emoji: "🤔",
      action: "add",
    });
  });

  it.each(["👍\u200d", "\u200d👍", "👍\u200d\ufe0f", "👍👍", "a"])(
    "answers 422 for the emoji %j without calling the engine",
    async (emoji) => {
      expect((await POST(req({ ...good, emoji }))).status).toBe(422);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("answers 413 for a 3 KB body without calling the engine", async () => {
    const res = await POST(req({ ...good, emoji: "x".repeat(3000) }));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      error: "TOO_LARGE",
      detail: "request body too large",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 415 for a non-JSON content type and 422 for a bad shape", async () => {
    const wrongType = await POST(req(good, { "Content-Type": "text/plain" }));
    expect(wrongType.status).toBe(415);
    const bad = await POST(req({ ...good, action: "nuke" }));
    expect(bad.status).toBe(422);
    expect(JSON.stringify(await bad.json())).not.toContain("nuke");
    expect((await POST(req("{not json"))).status).toBe(422);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [403, "BAD_TOKEN"],
    [409, "CAP"],
    [429, "TOO_MANY_CHANGES"],
  ])("passes the engine's %i through", async (status, error) => {
    engineReply(status, { error, detail: "d" }, { "Retry-After": "60" });
    const res = await POST(req(good));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error, detail: "d" });
    expect(res.headers.get("Retry-After")).toBe("60");
  });

  it("answers 503 STORE_UNAVAILABLE when fetch rejects", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("down"));
    const res = await POST(req(good));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "STORE_UNAVAILABLE",
      detail: "reactions unavailable",
    });
    expect(res.headers.get("Retry-After")).toBe("30");
  });

  it("answers 502 INTERNAL when the engine returns a non-JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("<html>", { status: 502 }));
    const res = await POST(req(good));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "INTERNAL",
      detail: "bad engine response",
    });
  });

  it("answers 413 for a chunked body over 2 KB with no content-length, and cancels it", async () => {
    let cancelled = false;
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      pull(c) {
        c.enqueue(enc.encode("x".repeat(1024)));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request("http://localhost/api/reaction", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    const res = await POST({ request } as never);
    expect(res.status).toBe(413);
    expect(cancelled).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 413 early when content-length is over the limit", async () => {
    const res = await POST(req(good, { "Content-Length": "5000" }));
    expect(res.status).toBe(413);
  });

  it("answers 503 REACTIONS_OFF without INTEL_ENGINE_URL", async () => {
    const saved = process.env.INTEL_ENGINE_URL;
    delete process.env.INTEL_ENGINE_URL;
    try {
      const res = await POST(req(good));
      expect(res.status).toBe(503);
      expect((await res.json()).error).toBe("REACTIONS_OFF");
    } finally {
      process.env.INTEL_ENGINE_URL = saved;
    }
  });

  it.each([
    ["an array", 200, []],
    ["a string", 200, "ok"],
    ["a success body with the wrong shape", 200, { emojis: "x" }],
    ["an error missing detail", 403, { error: "BAD_TOKEN" }],
    ["an error array", 500, ["x"]],
  ])(
    "answers 502 INTERNAL for %s from the engine",
    async (_n, status, body) => {
      engineReply(status, body);
      const res = await POST(req(good));
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({
        error: "INTERNAL",
        detail: "bad engine response",
      });
    },
  );

  it("logs and passes through an engine 401", async () => {
    engineReply(401, { error: "BAD_KEY", detail: "missing or wrong API key" });
    const res = await POST(req(good));
    expect(res.status).toBe(401);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/reaction/confirm", () => {
  it("forwards a confirmation to the confirm path", async () => {
    engineReply(200, { emojis: ["🤔"] });
    const { emoji: _e, action: _a, ...rest } = good;
    const res = await CONFIRM(
      req({ ...rest, meaning: "I am unsure", tone: "neutral" }),
    );
    expect(res.status).toBe(200);
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("http://engine.test/brain/reaction/confirm");
    expect(JSON.parse(String(init!.body)).meaning).toBe("I am unsure");
  });
  it("rejects an unknown tone", async () => {
    const { emoji: _e, action: _a, ...rest } = good;
    const res = await CONFIRM(req({ ...rest, meaning: "x", tone: "angry" }));
    expect(res.status).toBe(422);
  });
});

describe("GET /api/reaction/top", () => {
  it("returns the quick row with the cache header", async () => {
    engineReply(200, { emojis: [{ emoji: "🔥", count: 9 }] });
    const res = await TOP({} as never);
    expect((await res.json()).quick).toEqual([
      "👍",
      "👎",
      "🔥",
      "🤔",
      "💡",
      "😂",
    ]);
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=3600");
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe(
      "http://analytics.test/api/stats/reactions/top",
    );
  });
  const starter = ["👍", "👎", "🤔", "💡", "😂", "❤️"];
  const fallbackCase = async (res: Response) => {
    expect((await res.json()).quick).toEqual(starter);
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=60");
  };
  it("falls back to the starter row with a 60 s cache on failure", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("down"));
    await fallbackCase(await TOP({} as never));
  });
  it("falls back when the request times out", async () => {
    vi.mocked(fetch).mockRejectedValue(
      new DOMException("timed out", "TimeoutError"),
    );
    await fallbackCase(await TOP({} as never));
  });
  it("falls back on invalid JSON", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("{nope", { status: 200 }));
    await fallbackCase(await TOP({} as never));
  });
  it("falls back when ANALYTICS_URL is unset", async () => {
    const saved = process.env.ANALYTICS_URL;
    delete process.env.ANALYTICS_URL;
    try {
      await fallbackCase(await TOP({} as never));
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      process.env.ANALYTICS_URL = saved;
    }
  });
  it("falls back on a bad status", async () => {
    engineReply(500, {});
    await fallbackCase(await TOP({} as never));
  });
});
