// @vitest-environment happy-dom
// The reaction bar and reading prompt with the real useReactions hook: liveness comes
// from markLive, not from a stub, so a fresh answer must show its controls.
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { UIMessage } from "ai";
import { AssistantMessageList } from "../AssistantMessageList";
import { REACTIONS_KEY, useReactions } from "../useReactions";

// the picker would fetch emoji data from a CDN; keep these tests offline
vi.mock("@aazucena/ui", async (original) => ({
  ...(await original<typeof import("@aazucena/ui")>()),
  EmojiPicker: () => <div data-testid="picker" />,
}));

const QUICK = ["👍", "👎", "😂", "😮", "❤️", "🎉"];

const answer = (id: string, text: string, ...extra: object[]): UIMessage =>
  ({
    id: `a-${id}`,
    role: "assistant",
    parts: [
      { type: "text", text },
      {
        type: "data-trajectory",
        data: { trajectoryId: id, reactionToken: `tok-${id}` },
      },
      ...extra,
    ],
  }) as UIMessage;

const reading = {
  type: "data-reaction-reading",
  data: {
    trajectoryId: "t1",
    reactionToken: "tok-t1",
    mode: "reading",
    reading: "You found that funny.",
    meanings: [
      { text: "That was funny", tone: "positive" },
      { text: "That was too long", tone: "negative" },
    ],
  },
};

/** Marks `live` answers as the chat does for answers that streamed in this tab. */
function Harness({
  messages,
  live,
}: {
  messages: UIMessage[];
  live: string[];
}) {
  const reactions = useReactions();
  React.useEffect(() => {
    for (const id of live) reactions.markLive(id);
  }, [live, reactions]);
  return (
    <AssistantMessageList
      messages={messages}
      reactions={reactions}
      quick={QUICK}
      onPurpose={() => {}}
      onChoice={(m) => void reactions.confirm("t1", "tok-t1", m.text, m.tone)}
      onSomethingElse={() => {}}
    />
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  fetchMock = vi.fn(
    async () => new Response(JSON.stringify({}), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const posts = (path: string) =>
  fetchMock.mock.calls.filter((c) => c[0] === path);

describe("reactions with the real useReactions hook", () => {
  it("a fresh latest answer shows the quick row and the add button", async () => {
    render(<Harness messages={[answer("t1", "Hello.")]} live={["t1"]} />);
    const group = await screen.findByRole("group", { name: "Reactions" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual([...QUICK.map((e) => `${e} reaction`), "Add reaction"]);
    fireEvent.click(within(group).getByRole("button", { name: "😂 reaction" }));
    await waitFor(() => expect(posts("/api/reaction")).toHaveLength(1));
  });

  it("a fresh reading has clickable choices that confirm", async () => {
    render(
      <Harness
        messages={[answer("t1", "You found that funny.\n\nMore.", reading)]}
        live={["t1"]}
      />,
    );
    const choice = (await screen.findByRole("button", {
      name: "That was funny",
    })) as HTMLButtonElement;
    await waitFor(() => expect(choice.disabled).toBe(false));
    fireEvent.click(choice);
    await waitFor(() => expect(posts("/api/reaction/confirm")).toHaveLength(1));
    expect(
      JSON.parse(String(posts("/api/reaction/confirm")[0]![1].body)),
    ).toMatchObject({ trajectoryId: "t1", meaning: "That was funny" });
  });

  it("a reloaded answer shows its chips read-only and its choices disabled", () => {
    localStorage.setItem(
      REACTIONS_KEY,
      JSON.stringify({ t1: { emojis: ["😂"], read: false, live: true } }),
    );
    render(
      <Harness
        messages={[answer("t1", "You found that funny.\n\nMore.", reading)]}
        live={[]}
      />,
    );
    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
    expect(screen.queryByRole("button", { name: "👍 reaction" })).toBeNull();
    expect(screen.getAllByText("😂").length).toBeGreaterThan(0);
    const choices = screen.getAllByRole("button", {
      name: /That was funny|That was too long/,
    }) as HTMLButtonElement[];
    expect(choices.every((b) => b.disabled)).toBe(true);
    for (const b of choices) fireEvent.click(b);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
