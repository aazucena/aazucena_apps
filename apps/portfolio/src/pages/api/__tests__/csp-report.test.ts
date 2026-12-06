import { beforeEach, describe, expect, it, vi } from "vitest";

const captureMessage = vi.fn();
vi.mock("@sentry/astro", () => ({
  withScope: (fn: (scope: unknown) => void) =>
    fn({ setTag: vi.fn(), setContext: vi.fn() }),
  captureMessage: (...args: unknown[]) => captureMessage(...args),
}));

import { ALL, POST } from "../csp-report";

const post = (body: string, headers: Record<string, string> = {}) =>
  POST({
    request: new Request("http://localhost/api/csp-report", {
      method: "POST",
      body,
      headers,
    }),
  } as never);

const legacy = {
  "csp-report": {
    "document-uri": "https://aazucena.com/blog?token=abc",
    "violated-directive": "script-src-elem",
    "blocked-uri": "https://evil.example/x.js?k=v",
  },
};

beforeEach(() => captureMessage.mockClear());

describe("POST /api/csp-report", () => {
  it("accepts a legacy report and forwards a summary without query strings", async () => {
    const res = await post(JSON.stringify(legacy), {
      "content-type": "application/csp-report",
    });
    expect(res.status).toBe(204);
    expect(captureMessage).toHaveBeenCalledTimes(1);
    const message = String(captureMessage.mock.calls[0]![0]);
    expect(message).toContain("script-src-elem");
    expect(message).toContain("https://evil.example/x.js");
    expect(message).not.toContain("token=abc");
    expect(message).not.toContain("k=v");
  });

  it("accepts a Reporting API array", async () => {
    const res = await post(
      JSON.stringify([
        {
          type: "csp-violation",
          body: {
            documentURL: "https://aazucena.com/",
            effectiveDirective: "img-src",
            blockedURL: "https://x.example/a.png",
          },
        },
      ]),
    );
    expect(res.status).toBe(204);
    expect(String(captureMessage.mock.calls[0]![0])).toContain("img-src");
  });

  it("answers 413 for a body over the cap, without reading it into Sentry", async () => {
    const res = await post("x".repeat(20 * 1024));
    expect(res.status).toBe(413);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("answers 400 for a body that is not a report", async () => {
    for (const body of ["not json", "null", "3", "{}", "[]"]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("answers 405 with Allow: POST for other methods", async () => {
    const res = ALL({
      request: new Request("http://localhost/api/csp-report", {
        method: "GET",
      }),
    } as never);
    expect((await res).status).toBe(405);
    expect((await res).headers.get("Allow")).toBe("POST");
  });
});
