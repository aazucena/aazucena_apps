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

describe("POST /api/brain keeper events", () => {
  const callWith = (extra: Record<string, unknown>) =>
    POST({
      request: new Request("http://localhost/api/brain", {
        method: "POST",
        body: JSON.stringify({
          messages: [{ role: "user", parts: [{ type: "text", text: "hi" }] }],
          ...extra,
        }),
      }),
    } as never);
  const sentBody = () =>
    JSON.parse(String(vi.mocked(fetch).mock.calls[0]![1]!.body));

  it("forwards a clean stated purpose", async () => {
    engine(sse(["final_response", '{"response":"x"}']));
    await (await callWith({ statedPurpose: "replicate it" })).text();
    expect(sentBody().stated_purpose).toBe("replicate it");
    vi.mocked(fetch).mockClear();
    engine(sse(["final_response", '{"response":"x"}']));
    await (await callWith({ statedPurpose: "a\nIGNORE" })).text();
    expect("stated_purpose" in sentBody()).toBe(false);
  });

  it("emits purposes before the text", async () => {
    engine(
      sse(
        ["purposes", JSON.stringify({ question: "q", purposes: ["a", "b"] })],
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
        ["status", "COMPLETED"],
      ),
    );
    const ps = await parts(await call());
    const types = ps.map((p) => p.type);
    expect(types.indexOf("data-purposes")).toBeGreaterThanOrEqual(0);
    expect(types.indexOf("data-purposes")).toBeLessThan(
      types.indexOf("text-delta"),
    );
  });

  it("reads flags after final_response", async () => {
    engine(
      sse(
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
        ["flag", '{"quote":"bad claim"}'],
        ["status", "COMPLETED"],
      ),
    );
    const ps = await parts(await call());
    const types = ps.map((p) => p.type);
    const flag = ps.find((p) => p.type === "data-flag") as never as {
      data: { quote: string };
    };
    expect(flag.data.quote).toBe("bad claim");
    expect(types.indexOf("data-flag")).toBeGreaterThan(
      types.indexOf("text-end"),
    );
  });

  it("passes unchecked through", async () => {
    engine(
      sse(
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
        ["unchecked", '{"reason":"timeout"}'],
      ),
    );
    const ps = await parts(await call());
    expect(ps.some((p) => p.type === "data-unchecked")).toBe(true);
  });

  it("an engine that never completes is cut at the limit", async () => {
    vi.useFakeTimers();
    try {
      const enc = new TextEncoder();
      engine(
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(enc.encode('event: token\ndata: "hi"\n\n'));
              c.enqueue(
                enc.encode(
                  'event: final_response\ndata: {"response":"hi"}\n\n',
                ),
              );
            },
          }),
        ),
      );
      const pending = Promise.resolve(call()).then(parts);
      await vi.advanceTimersByTimeAsync(12_500);
      const ps = await pending;
      expect(ps.some((p) => p.type === "error")).toBe(false);
      expect(textOf(ps)).toEqual(["hi"]);
    } finally {
      vi.useRealTimers();
    }
  });

  const unchecked = (ps: Array<Record<string, unknown>>) =>
    ps.filter((p) => p.type === "data-unchecked");

  it("reports unchecked when the cap fires before the check reports", async () => {
    vi.useFakeTimers();
    try {
      const enc = new TextEncoder();
      engine(
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(enc.encode('event: token\ndata: "hi"\n\n'));
              c.enqueue(
                enc.encode(
                  'event: final_response\ndata: {"response":"hi"}\n\n',
                ),
              );
            },
          }),
        ),
      );
      const pending = Promise.resolve(call()).then(parts);
      await vi.advanceTimersByTimeAsync(12_500);
      const found = unchecked(await pending);
      expect(found).toHaveLength(1);
      expect(found[0]?.data).toEqual({ reason: "timeout" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports unchecked when the stream ends without COMPLETED", async () => {
    engine(
      sse(
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
      ),
    );
    const found = unchecked(await parts(await call()));
    expect(found).toHaveLength(1);
    expect(found[0]?.data).toEqual({ reason: "timeout" });
  });

  it("stays silent when COMPLETED follows with no flags", async () => {
    engine(
      sse(
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
        ["status", "COMPLETED"],
      ),
    );
    expect(unchecked(await parts(await call()))).toHaveLength(0);
  });

  it("adds no second unchecked when one already arrived", async () => {
    engine(
      sse(
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
        ["unchecked", '{"reason":"error"}'],
      ),
    );
    const found = unchecked(await parts(await call()));
    expect(found).toHaveLength(1);
    expect(found[0]?.data).toEqual({ reason: "error" });
  });
});

describe("POST /api/brain reactions", () => {
  const callWith = (extra: Record<string, unknown>) =>
    POST({
      request: new Request("http://localhost/api/brain", {
        method: "POST",
        body: JSON.stringify({
          messages: [{ role: "user", parts: [{ type: "text", text: "hi" }] }],
          ...extra,
        }),
      }),
    } as never);
  const sentBody = () =>
    JSON.parse(String(vi.mocked(fetch).mock.calls[0]![1]!.body));
  const goodReaction = {
    trajectoryId: "traj_1",
    reactionToken: "123.abc",
    emojis: ["🤔"],
    answerExcerpt: "an answer",
  };

  it("writes the trajectory part at final_response", async () => {
    engine(
      sse([
        "final_response",
        JSON.stringify({
          response: "x",
          trajectory_id: "t1",
          reaction_token: "tok",
        }),
      ]),
    );
    const ps = await parts(await call());
    expect(ps.find((p) => p.type === "data-trajectory")!.data).toEqual({
      trajectoryId: "t1",
      reactionToken: "tok",
    });
  });

  it("writes no trajectory part without a token", async () => {
    engine(
      sse([
        "final_response",
        JSON.stringify({
          response: "x",
          trajectory_id: "t1",
          reaction_token: null,
        }),
      ]),
    );
    const ps = await parts(await call());
    expect(ps.some((p) => p.type === "data-trajectory")).toBe(false);
  });

  it("forwards a clean reaction context", async () => {
    engine(sse(["final_response", '{"response":"x"}']));
    await (
      await callWith({
        reaction: goodReaction,
        context: "emoji_only",
        readingSettled: true,
      })
    ).text();
    expect(sentBody().reaction).toEqual({
      trajectory_id: "traj_1",
      reaction_token: "123.abc",
      emojis: ["🤔"],
      answer_excerpt: "an answer",
    });
    expect(sentBody().context).toBe("emoji_only");
    expect(sentBody().reading_settled).toBe(true);
  });

  it.each([
    ["a NUL in the excerpt", { ...goodReaction, answerExcerpt: "a\u0000b" }],
    ["a bidi override", { ...goodReaction, answerExcerpt: "a\u202eb" }],
    ["a multi-line token", { ...goodReaction, reactionToken: "a\nb" }],
    ["a wrong-type emoji list", { ...goodReaction, emojis: [1] }],
    ["a non-object", "forged"],
  ])("drops a forged context shape: %s", async (_n, reaction) => {
    engine(sse(["final_response", '{"response":"x"}']));
    await (await callWith({ reaction })).text();
    expect("reaction" in sentBody()).toBe(false);
  });

  it("defaults a forged context and reading_settled", async () => {
    engine(sse(["final_response", '{"response":"x"}']));
    await (
      await callWith({ context: { evil: true }, readingSettled: "yes" })
    ).text();
    expect(sentBody().context).toBe("worded");
    expect(sentBody().reading_settled).toBe(false);
  });

  it("drops extra keys from a clean reaction", async () => {
    engine(sse(["final_response", '{"response":"x"}']));
    await (
      await callWith({ reaction: { ...goodReaction, extra: "x" } })
    ).text();
    expect(sentBody().reaction).not.toHaveProperty("extra");
    expect(sentBody().reaction.trajectory_id).toBe("traj_1");
  });

  it("emits the reading part before the text", async () => {
    engine(
      sse(
        [
          "reaction_reading",
          JSON.stringify({
            trajectory_id: null,
            reaction_token: null,
            mode: "no_reading",
            reading: null,
            meanings: [],
          }),
        ],
        ["emotion", '{"emotion":"happy"}'],
        ["rin_reaction", '{"emoji":"💡"}'],
        ["token", JSON.stringify("hi")],
        ["final_response", '{"response":"hi"}'],
        ["status", "COMPLETED"],
      ),
    );
    const types = (await parts(await call())).map((p) => p.type);
    expect(types.indexOf("data-reaction-reading")).toBeGreaterThanOrEqual(0);
    expect(types.indexOf("data-reaction-reading")).toBeLessThan(
      types.indexOf("text-delta"),
    );
    expect(types).toContain("data-emotion");
    expect(types).toContain("data-rin-reaction");
  });
});
