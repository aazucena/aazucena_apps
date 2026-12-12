/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const chat = vi.hoisted(() => ({
  messages: [] as any[],
  sendMessage: vi.fn(),
  status: "ready",
}));

vi.mock("@ai-sdk/react", () => ({
  useChat: () => ({
    messages: chat.messages,
    sendMessage: chat.sendMessage,
    status: chat.status,
    setMessages: vi.fn(),
    regenerate: vi.fn(),
    clearError: vi.fn(),
    stop: vi.fn(),
  }),
}));

import { useAssistantChat } from "../useAssistantChat";
import { STORAGE_KEY } from "../constants";
import { REACTIONS_KEY } from "../useReactions";

const answer = (id: string, traj: string, extra: any[] = []) => ({
  id,
  role: "assistant",
  parts: [
    { type: "text", text: `answer ${id}` },
    {
      type: "data-trajectory",
      data: { trajectoryId: traj, reactionToken: "tok" },
    },
    ...extra,
  ],
});
const user = (id: string, text: string) => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});
const reading = {
  type: "data-reaction-reading",
  data: {
    trajectoryId: "t1",
    reactionToken: "tok",
    mode: "reading",
    reading: "r",
    meanings: [],
  },
};

const lastBody = () => chat.sendMessage.mock.calls.at(-1)![1].body;

beforeEach(() => {
  localStorage.clear();
  chat.messages = [];
  chat.status = "ready";
  chat.sendMessage = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function react(result: any, traj: string, emoji: string) {
  await act(() => result.current.reactions.toggle(traj, "tok", emoji));
}

function send(result: any, text: string) {
  act(() => {
    result.current.setInput(text);
  });
  act(() => result.current.handleSend());
}

describe("useAssistantChat reactions", () => {
  it("never sends reactions on reloaded answers", async () => {
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(chat.messages));
    localStorage.setItem(
      REACTIONS_KEY,
      JSON.stringify({ t1: { emojis: ["🤔"], read: false, live: true } }),
    );
    const { result } = renderHook(() => useAssistantChat());
    send(result, "and more?");
    expect(lastBody().reaction).toBeUndefined();
  });

  it("an emoji-only message after reload does not toggle on the old answer", () => {
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    const { result } = renderHook(() => useAssistantChat());
    send(result, "😂");
    const posts = (fetch as any).mock.calls.filter(
      (c: any[]) => c[0] === "/api/reaction",
    );
    expect(posts).toHaveLength(0);
    expect(result.current.reactions.get("t1").emojis).toEqual([]);
    expect(lastBody().reaction).toBeUndefined();
  });

  it("sends unread reactions once and marks them read", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    rerender();
    await react(result, "t1", "🤔");
    send(result, "why?");
    expect(lastBody().reaction).toMatchObject({
      trajectoryId: "t1",
      emojis: ["🤔"],
      answerExcerpt: "answer a1",
    });
    expect(lastBody().context).toBe("worded");
    chat.messages = [
      ...chat.messages,
      user("u1", "why?"),
      answer("a2", "t2", [
        { ...reading, data: { ...reading.data, trajectoryId: "t2" } },
      ]),
    ];
    rerender();
    expect(result.current.reactions.get("t1").read).toBe(true);
    send(result, "next");
    expect(lastBody().reaction).toBeUndefined();
  });

  it("keeps reactions unread when the reply asks a purpose and sends them with the next message", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    rerender();
    await react(result, "t1", "🤔");
    send(result, "why?");
    chat.messages = [
      ...chat.messages,
      user("u1", "why?"),
      answer("a2", "t2", [
        {
          type: "data-purposes",
          data: { question: "q", purposes: ["a", "b"] },
        },
      ]),
    ];
    rerender();
    expect(result.current.reactions.get("t1").read).toBe(false);
    send(result, "hiring");
    expect(lastBody().reaction).toMatchObject({
      trajectoryId: "t1",
      emojis: ["🤔"],
    });
  });

  it("sends emoji_only after two emoji messages", () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "😂"), answer("a1", "t1")];
    rerender();
    send(result, "🎉");
    expect(lastBody().context).toBe("emoji_only");
    chat.messages = [user("u0", "hello"), answer("a1", "t1")];
    rerender();
    send(result, "🎉");
    expect(lastBody().context).toBe("worded");
  });

  it("records a big emoji as a reaction on the previous answer", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    rerender();
    send(result, "👨‍👩‍👧");
    await act(async () => {});
    expect(result.current.reactions.get("t1").emojis).toEqual(["👨‍👩‍👧"]);
    expect(lastBody().reaction).toMatchObject({ emojis: ["👨‍👩‍👧"] });
    const calls = (fetch as any).mock.calls.filter(
      (c: any[]) => c[0] === "/api/reaction",
    );
    expect(JSON.parse(calls[0][1].body)).toMatchObject({ action: "add" });
  });

  it("never puts an emoji the engine's rule refuses in the body", async () => {
    const KISS = "👩🏻\u200d❤️\u200d💋\u200d👨🏼"; // one grapheme, 35 UTF-8 bytes
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    rerender();
    send(result, `🎉 ${KISS}`);
    await act(async () => {});
    expect(lastBody().reaction).toMatchObject({ emojis: ["🎉"] });
    const posted = (fetch as any).mock.calls
      .filter((c: any[]) => c[0] === "/api/reaction")
      .map((c: any[]) => JSON.parse(c[1].body).emoji);
    expect(posted).toEqual(["🎉"]);
  });

  it("drops a stored emoji the rule refuses from the next body", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    rerender();
    await react(result, "t1", "🤔");
    await react(result, "t1", "🎉\u200d");
    send(result, "why?");
    expect(lastBody().reaction.emojis).toEqual(["🤔"]);
  });

  it("reads data-emotion for Rin's face", () => {
    chat.messages = [
      user("u0", "hi"),
      {
        id: "a1",
        role: "assistant",
        parts: [{ type: "data-emotion", data: { emotion: "happy" } }],
      },
    ];
    const { result } = renderHook(() => useAssistantChat());
    expect(result.current.currentEmotion).toBe("happy");
  });

  it("fetches the quick row once", async () => {
    renderHook(() => useAssistantChat());
    await act(async () => {});
    const urls = (fetch as any).mock.calls.map((c: any[]) => c[0]);
    expect(urls.filter((u: string) => u === "/api/reaction/top")).toHaveLength(
      1,
    );
  });

  it("a reading on an earlier answer does not mark new reactions read", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1", [reading])];
    rerender();
    await react(result, "t1", "🤔");
    send(result, "why?");
    expect(lastBody().reaction).toMatchObject({ trajectoryId: "t1" });
    // before the new user message lands the last message is still the older answer with a reading;
    // another change to the store re-runs the effect against it
    await react(result, "t1", "🔥");
    expect(result.current.reactions.get("t1").read).toBe(false);
    chat.messages = [...chat.messages, user("u1", "why?")];
    rerender();
    expect(result.current.reactions.get("t1").read).toBe(false);
    chat.messages = [
      ...chat.messages,
      answer("a2", "t2", [
        { ...reading, data: { ...reading.data, trajectoryId: "t2" } },
      ]),
    ];
    rerender();
    expect(result.current.reactions.get("t1").read).toBe(true);
  });

  it("thumbs are not sent for reading", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1")];
    rerender();
    await react(result, "t1", "👍🏽");
    await react(result, "t1", "🤔");
    send(result, "why?");
    expect(lastBody().reaction.emojis).toEqual(["🤔"]);
  });

  it("answerWithChoice confirms then sends with readingSettled", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [user("u0", "hi"), answer("a1", "t1", [reading])];
    rerender();
    await act(() =>
      result.current.answerWithChoice({ text: "I liked it", tone: "positive" }),
    );
    const urls = (fetch as any).mock.calls.map((c: any[]) => c[0]);
    expect(urls).toContain("/api/reaction/confirm");
    expect(chat.sendMessage.mock.calls.at(-1)![0]).toEqual({
      text: "I liked it",
    });
    expect(lastBody().readingSettled).toBe(true);
  });

  it("answerWithChoice skips confirm when the reading has no trajectory", async () => {
    const { result, rerender } = renderHook(() => useAssistantChat());
    chat.messages = [
      user("u0", "😂"),
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "data-reaction-reading",
            data: {
              trajectoryId: null,
              reactionToken: null,
              mode: "reading",
              reading: "r",
              meanings: [],
            },
          },
        ],
      },
    ];
    rerender();
    await act(() =>
      result.current.answerWithChoice({ text: "just fun", tone: "positive" }),
    );
    const urls = (fetch as any).mock.calls.map((c: any[]) => c[0]);
    expect(urls).not.toContain("/api/reaction/confirm");
    expect(lastBody().readingSettled).toBe(true);
  });
});
