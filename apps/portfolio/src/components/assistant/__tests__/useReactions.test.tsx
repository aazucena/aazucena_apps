// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { REACTIONS_KEY, VISITOR_KEY, useReactions } from "../useReactions";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const stubFetch = (status: number, body: unknown = {}) => {
  const fn = vi.fn(
    async (..._args: unknown[]) =>
      new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
};

describe("useReactions", () => {
  it("creates and keeps a visitor id", () => {
    const first = renderHook(() => useReactions()).result.current.visitorId;
    expect(first).toMatch(/[0-9a-f-]{36}/);
    expect(localStorage.getItem(VISITOR_KEY)).toBe(first);
    cleanup();
    expect(renderHook(() => useReactions()).result.current.visitorId).toBe(
      first,
    );
  });

  it("adds a chip at once and posts it", async () => {
    const fetchMock = stubFetch(200);
    const { result } = renderHook(() => useReactions());
    result.current.markLive("t1");
    await act(() => result.current.toggle("t1", "tok", "👨‍👩‍👧"));
    expect(result.current.get("t1")).toEqual({
      emojis: ["👨‍👩‍👧"],
      read: false,
      live: true,
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(init.body as string)).toMatchObject({
      trajectoryId: "t1",
      emoji: "👨‍👩‍👧",
      action: "add",
    });
  });

  it("reverts the chip when the engine refuses", async () => {
    stubFetch(503, { error: "OVERLOADED" });
    const { result } = renderHook(() => useReactions());
    result.current.markLive("t1");
    await act(() => result.current.toggle("t1", "tok", "🏳️‍🌈"));
    expect(result.current.get("t1").emojis).toEqual([]);
    expect(result.current.lastError).toBe("OVERLOADED");
  });

  it("reverts when fetch throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("down");
      }),
    );
    const { result } = renderHook(() => useReactions());
    result.current.markLive("t1");
    await act(() => result.current.toggle("t1", "tok", "👍🏽"));
    expect(result.current.get("t1").emojis).toEqual([]);
    expect(result.current.lastError).toBe("NETWORK");
  });

  it("refuses to toggle a reaction on a reloaded answer", async () => {
    const fetchMock = stubFetch(200);
    const { result } = renderHook(() => useReactions());
    await act(() => result.current.toggle("old", "tok", "🎉"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.get("old").emojis).toEqual([]);
    expect(result.current.lastError).toBe("NOT_LIVE");
  });

  it("refuses to confirm on a reloaded answer", async () => {
    const fetchMock = stubFetch(200);
    const { result } = renderHook(() => useReactions());
    await act(() =>
      result.current.confirm("old", "tok", "I liked it", "positive"),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.lastError).toBe("NOT_LIVE");
  });

  it("restores entries from storage as not live, whatever the stored flag says", () => {
    localStorage.setItem(
      REACTIONS_KEY,
      JSON.stringify({ t1: { emojis: ["🇨🇦"], read: false, live: true } }),
    );
    const { result } = renderHook(() => useReactions());
    expect(result.current.get("t1")).toEqual({
      emojis: ["🇨🇦"],
      read: false,
      live: false,
    });
  });

  it("an answer marked live in this tab is live with no reactions yet", () => {
    const { result } = renderHook(() => useReactions());
    expect(result.current.get("t1").live).toBe(false);
    act(() => result.current.markLive("t1"));
    expect(result.current.get("t1")).toEqual({
      emojis: [],
      read: false,
      live: true,
    });
    expect(result.current.get("t2").live).toBe(false);
  });

  it("does not store liveness", async () => {
    stubFetch(200);
    const { result } = renderHook(() => useReactions());
    act(() => result.current.markLive("t1"));
    await act(() => result.current.toggle("t1", "tok", "🎉"));
    expect(JSON.parse(localStorage.getItem(REACTIONS_KEY)!)).toEqual({
      t1: { emojis: ["🎉"], read: false },
    });
  });

  it("survives a storage that throws", async () => {
    stubFetch(200);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const { result } = renderHook(() => useReactions());
    result.current.markLive("t1");
    await act(() => result.current.toggle("t1", "tok", "🎉"));
    await waitFor(() =>
      expect(result.current.get("t1").emojis).toEqual(["🎉"]),
    );
    vi.restoreAllMocks();
  });

  it("posts a confirmed meaning", async () => {
    const fetchMock = stubFetch(200);
    const { result } = renderHook(() => useReactions());
    result.current.markLive("t1");
    await act(() =>
      result.current.confirm("t1", "tok", "I liked it", "positive"),
    );
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/reaction/confirm");
  });

  it("marks read", async () => {
    stubFetch(200);
    const { result } = renderHook(() => useReactions());
    result.current.markLive("t1");
    await act(() => result.current.toggle("t1", "tok", "🎉"));
    act(() => result.current.markRead("t1"));
    expect(result.current.get("t1").read).toBe(true);
  });

  it("a late failure does not undo a later successful toggle", async () => {
    const gates: Array<(r: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            gates.push(resolve);
          }),
      ),
    );
    const { result } = renderHook(() => useReactions());
    act(() => result.current.markLive("t1"));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.toggle("t1", "tok", "🎉", "add");
      second = result.current.toggle("t1", "tok", "🔥", "add");
    });
    expect(result.current.get("t1").emojis).toEqual(["🎉", "🔥"]);
    await act(async () => {});
    await act(async () => {
      gates[0]!(new Response("{}", { status: 503 }));
      await first;
    });
    expect(result.current.get("t1").emojis).toEqual(["🔥"]);
    await act(async () => {});
    await act(async () => {
      gates[1]!(new Response("{}", { status: 200 }));
      await second;
    });
    expect(result.current.get("t1").emojis).toEqual(["🔥"]);
    expect(result.current.lastError).toBeNull();
  });

  it("restores a replaced thumb when the replacing thumb is refused", async () => {
    const answers = [200, 503];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: answers.shift() })),
    );
    const { result } = renderHook(() => useReactions());
    act(() => result.current.markLive("t1"));
    await act(() => result.current.toggle("t1", "tok", "👍", "add"));
    await act(() => result.current.toggle("t1", "tok", "👎", "add"));
    expect(result.current.get("t1").emojis).toEqual(["👍"]);
  });

  it("three emoji-only toggles all land in order", async () => {
    const fetchMock = stubFetch(200);
    const { result } = renderHook(() => useReactions());
    act(() => result.current.markLive("t1"));
    await act(async () => {
      await Promise.all(
        ["😂", "🏳️‍🌈", "👨‍👩‍👧"].map((e) =>
          result.current.toggle("t1", "tok", e, "add"),
        ),
      );
    });
    expect(result.current.get("t1").emojis).toEqual(["😂", "🏳️‍🌈", "👨‍👩‍👧"]);
    const sent = fetchMock.mock.calls.map(
      (c) => JSON.parse((c[1] as RequestInit).body as string).emoji,
    );
    expect(sent).toEqual(["😂", "🏳️‍🌈", "👨‍👩‍👧"]);
  });
});
