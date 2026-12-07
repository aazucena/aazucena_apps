import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.INTEL_ENGINE_URL = "http://engine.test";
});

const chunks = (text: string) => [
  { type: "start" },
  { type: "text-start", id: "c" },
  { type: "text-delta", id: "c", delta: text },
  { type: "text-end", id: "c" },
  { type: "finish" },
];

const { createRinChatStream } = vi.hoisted(() => ({
  createRinChatStream: vi.fn(),
}));
vi.mock("../../../lib/utils/chat/rin-chat-stream", () => ({
  createRinChatStream,
}));

import { POST } from "../brain";

const sse = (...events: Array<[string, string]>) =>
  new Response(
    new ReadableStream({
      start(c) {
        const enc = new TextEncoder();
        for (const [e, d] of events)
          c.enqueue(enc.encode(`event: ${e}\ndata: ${d}\n\n`));
        c.close();
      },
    }),
  );

const call = () =>
  POST({
    request: new Request("http://localhost/api/brain", {
      method: "POST",
      body: JSON.stringify({
        messages: [{ role: "user", parts: [{ type: "text", text: "hi" }] }],
      }),
    }),
  } as never);

/** Parses the UI message stream response into its chunks. */
async function parts(res: Response) {
  const text = await res.text();
  return text
    .split("\n\n")
    .map((l) => l.replace(/^data: /, "").trim())
    .filter((l) => l && l !== "[DONE]")
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}
const textOf = (ps: Array<Record<string, unknown>>) =>
  ps.filter((p) => p.type === "text-delta").map((p) => p.delta);

beforeEach(() => {
  createRinChatStream.mockReset();
  createRinChatStream.mockImplementation(async () => {
    const make = () =>
      new ReadableStream({
        start(c) {
          for (const ch of chunks("chat answer")) c.enqueue(ch);
          c.close();
        },
      });
    return {
      toUIMessageStream: make,
      toUIMessageStreamResponse: () =>
        new Response(
          chunks("chat answer")
            .filter((c) => c.type === "text-delta")
            .map((c) => `data: ${JSON.stringify(c)}\n\n`)
            .join(""),
        ),
    };
  });
  vi.stubGlobal("fetch", vi.fn());
});

const engine = (r: Response | Error) =>
  vi.mocked(fetch).mockImplementation(async () => {
    if (r instanceof Error) throw r;
    return r;
  });

describe("POST /api/brain streaming", () => {
  it("streams token events as text deltas", async () => {
    engine(
      sse(
        ["node_start", "a"],
        ["token", JSON.stringify("PINNED ")],
        ["token", JSON.stringify("ANSWER")],
        ["final_response", JSON.stringify({ response: "PINNED ANSWER" })],
        ["status", "COMPLETED"],
      ),
    );
    expect(textOf(await parts(await call()))).toEqual(["PINNED ", "ANSWER"]);
  });

  it("decodes a token containing a newline", async () => {
    engine(
      sse(["token", '"a\\nb"'], ["final_response", '{"response":"a\\nb"}']),
    );
    expect(textOf(await parts(await call()))).toEqual(["a\nb"]);
  });

  it("ignores final_response text after tokens", async () => {
    engine(
      sse(
        ["token", JSON.stringify("one ")],
        ["token", JSON.stringify("two")],
        ["final_response", JSON.stringify({ response: "one two" })],
      ),
    );
    const ps = await parts(await call());
    expect(textOf(ps).join("")).toBe("one two");
    expect(ps.filter((p) => p.type === "text-end")).toHaveLength(1);
  });

  it("falls back to chat when the engine is unreachable", async () => {
    engine(new Error("down"));
    const res = await call();
    expect(await res.text()).toContain("chat answer");
    expect(createRinChatStream).toHaveBeenCalledTimes(1);
  });

  it("falls back to chat on an error before the first token", async () => {
    engine(sse(["node_start", "a"], ["status", "ERROR: boom"]));
    const ps = await parts(await call());
    expect(textOf(ps)).toEqual(["chat answer"]);
    expect(createRinChatStream).toHaveBeenCalledTimes(1);
  });

  it("keeps text and adds the message on an error after tokens", async () => {
    engine(
      sse(["token", JSON.stringify("PINNED ")], ["status", "ERROR: boom"]),
    );
    const ps = await parts(await call());
    expect(textOf(ps)).toEqual(["PINNED "]);
    const errors = ps.filter((p) => p.type === "error");
    expect(errors).toHaveLength(1);
    expect(errors[0]!.errorText).toBe("Rin lost the thread — try again.");
    expect(createRinChatStream).not.toHaveBeenCalled();
  });
});
