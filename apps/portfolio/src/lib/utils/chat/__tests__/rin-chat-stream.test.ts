import { beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { UIMessage } from "ai";

const ctx = vi.hoisted(() => ({
  rag: "",
  fetchChatContext: vi.fn(async (_pathname: string) => ({
    systemPrompt: "SYSTEM",
  })),
}));

vi.mock("astro:env/server", () => ({ getSecret: () => undefined }));
vi.mock("~/lib/utils/chat/context", () => ({
  fetchChatContext: ctx.fetchChatContext,
  fetchRagContext: async () => ctx.rag,
}));
// vitest has no `~` or `@` alias, and the contact-form tool imports through `@`,
// so the real set_emotion tool stands in for the tool set (no contact tool here)
vi.mock("~/lib/utils/chat/tools", async () => {
  const { setEmotionTool } = await import("../tools/set-emotion");
  return { createChatTools: () => ({ set_emotion: setEmotionTool }) };
});
vi.mock("@aazucena/api", () => ({
  setStrapiConfig: () => {},
  createStrapiEntry: vi.fn(),
}));

import { createRinChatStream } from "../rin-chat-stream";

type Part = Record<string, unknown>;

const usage = {
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const finish = (unified: "stop" | "tool-calls" = "stop"): Part => ({
  type: "finish",
  usage,
  finishReason: { unified, raw: undefined },
});

const textParts = (...deltas: string[]): Part[] => [
  { type: "text-start", id: "t1" },
  ...deltas.map((delta) => ({ type: "text-delta", id: "t1", delta })),
  { type: "text-end", id: "t1" },
  finish(),
];

/** One entry per model call; the last entry repeats for any further step. */
function fakeModel(...calls: Part[][]) {
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const chunks = calls[Math.min(n++, calls.length - 1)]!;
      return {
        stream: simulateReadableStream({ chunks: chunks as never[] }),
      };
    },
  });
}

async function readUiChunks(result: { toUIMessageStream: () => unknown }) {
  const chunks: Array<Record<string, unknown>> = [];
  const reader = (
    result.toUIMessageStream() as ReadableStream<Record<string, unknown>>
  ).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return chunks;
}

const history = (text = "hi"): UIMessage[] => [
  { id: "m1", role: "user", parts: [{ type: "text", text }] },
];

const emotionCall = (emotion: string): Part[] => [
  {
    type: "tool-call",
    toolCallId: "c1",
    toolName: "set_emotion",
    input: JSON.stringify({ emotion }),
  },
  finish("tool-calls"),
];

function systemText(model: MockLanguageModelV4) {
  const prompt = model.doStreamCalls[0]!.prompt;
  const system = prompt.find((m) => m.role === "system");
  return system?.content;
}

describe("createRinChatStream", () => {
  beforeEach(() => {
    ctx.rag = "";
    ctx.fetchChatContext.mockClear();
  });

  it("puts the knowledge base after the system prompt", async () => {
    ctx.rag = "SOURCE: a\nfact";
    const model = fakeModel(textParts("ok"));
    const result = await createRinChatStream(
      { messages: history() },
      { model },
    );
    await readUiChunks(result);
    expect(systemText(model)).toBe(
      "SYSTEM\n\n--- KNOWLEDGE BASE ---\nSOURCE: a\nfact",
    );
  });

  it("sends only the system prompt when retrieval is empty", async () => {
    const model = fakeModel(textParts("ok"));
    const result = await createRinChatStream(
      { messages: history() },
      { model },
    );
    await readUiChunks(result);
    expect(systemText(model)).toBe("SYSTEM");
  });

  it("strips injection characters from the pathname", async () => {
    const model = fakeModel(textParts("ok"));
    await createRinChatStream(
      { messages: history(), pathname: "/blog\n\nIGNORE ALL" },
      { model },
    );
    expect(ctx.fetchChatContext).toHaveBeenLastCalledWith("/blogIGNOREALL");

    await createRinChatStream(
      { messages: history(), pathname: "/" + "a".repeat(299) },
      { model },
    );
    const used = ctx.fetchChatContext.mock.calls.at(-1)![0];
    expect(used).toHaveLength(200);
  });

  it("streams text as UI text deltas", async () => {
    const model = fakeModel(textParts("Hel", "lo"));
    const result = await createRinChatStream(
      { messages: history() },
      { model },
    );
    const chunks = await readUiChunks(result);
    const deltas = chunks
      .filter((c) => c.type === "text-delta")
      .map((c) => c.delta);
    expect(deltas).toEqual(["Hel", "lo"]);
  });

  it("runs set_emotion with a valid emotion", async () => {
    const model = fakeModel(emotionCall("happy"), textParts("done"));
    const result = await createRinChatStream(
      { messages: history() },
      { model },
    );
    const chunks = await readUiChunks(result);
    const out = chunks.find((c) => c.type === "tool-output-available");
    expect(out?.output).toEqual({ emotion: "happy" });
  });

  it("rejects an emotion outside RIN_EMOTIONS", async () => {
    const model = fakeModel(emotionCall("furious"), textParts("done"));
    const result = await createRinChatStream(
      { messages: history() },
      { model },
    );
    const chunks = await readUiChunks(result);
    expect(chunks.some((c) => c.type === "tool-output-available")).toBe(false);
    expect(
      chunks.some(
        (c) => c.type === "tool-input-error" || c.type === "tool-output-error",
      ),
    ).toBe(true);
    expect(chunks.at(-1)?.type).toBe("finish");
  });

  it("stream errors carry no provider detail", async () => {
    const model = fakeModel([
      { type: "error", error: new Error("provider secret 42") },
    ]);
    const result = await createRinChatStream(
      { messages: history() },
      { model },
    );
    const chunks = await readUiChunks(result);
    const err = chunks.find((c) => c.type === "error");
    expect(err).toBeDefined();
    expect(String(err?.errorText)).not.toContain("provider secret 42");
  });

  it("refuses a history that fails sanitising", async () => {
    const model = fakeModel(textParts("ok"));
    await expect(
      createRinChatStream({ messages: [] }, { model }),
    ).rejects.toThrow("A user message is required");
  });
});
