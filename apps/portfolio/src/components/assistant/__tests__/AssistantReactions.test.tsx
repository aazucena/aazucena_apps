// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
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
import type { useReactions } from "../useReactions";

// the picker would fetch emoji data from a CDN; keep these tests offline
vi.mock("@aazucena/ui", async (original) => ({
  ...(await original<typeof import("@aazucena/ui")>()),
  EmojiPicker: () => <div data-testid="picker" />,
}));

afterEach(cleanup);

type Entry = { emojis: string[]; read: boolean; live: boolean };
const QUICK = ["👍", "👎", "😂", "😮", "❤️", "🎉"];

function stub(entries: Record<string, Partial<Entry>> = {}) {
  const toggle = vi.fn(async () => {});
  const reactions = {
    visitorId: "v",
    get: (id: string): Entry => ({
      emojis: [],
      read: false,
      live: false,
      ...entries[id],
    }),
    toggle,
    markRead: vi.fn(),
    confirm: vi.fn(),
    markLive: vi.fn(),
    lastError: null,
  } as unknown as ReturnType<typeof useReactions>;
  return { reactions, toggle };
}

const traj = (id: string) => ({
  type: "data-trajectory",
  data: { trajectoryId: id, reactionToken: `tok-${id}` },
});

const answer = (id: string, text: string, ...extra: object[]): UIMessage =>
  ({
    id: `a-${id}`,
    role: "assistant",
    parts: [{ type: "text", text }, traj(id), ...extra],
  }) as UIMessage;

const visitor = (id: string, text: string): UIMessage =>
  ({ id, role: "user", parts: [{ type: "text", text }] }) as UIMessage;

function renderList(
  messages: UIMessage[],
  reactions: ReturnType<typeof useReactions>,
  extra: Partial<React.ComponentProps<typeof AssistantMessageList>> = {},
) {
  const props = {
    onPurpose: vi.fn(),
    onChoice: vi.fn(),
    onSomethingElse: vi.fn(),
    ...extra,
  };
  render(
    <AssistantMessageList
      messages={messages}
      reactions={reactions}
      quick={QUICK}
      {...props}
    />,
  );
  return props;
}

const reading = (
  mode: "reading" | "no_reading",
  readingLine: string | null,
) => ({
  type: "data-reaction-reading",
  data: {
    trajectoryId: "t1",
    reactionToken: "tok-t1",
    mode,
    reading: readingLine,
    meanings: [
      { text: "That was funny", tone: "warm" },
      { text: "That was too long", tone: "cool" },
    ],
  },
});

describe("AssistantReactions", () => {
  it("shows the quick row on the latest answer and a click calls toggle", () => {
    const { reactions, toggle } = stub({ t1: { live: true } });
    renderList([visitor("u1", "hi"), answer("t1", "Hello.")], reactions);
    const group = screen.getByRole("group", { name: "Reactions" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "👍 reaction",
      "👎 reaction",
      "😂 reaction",
      "😮 reaction",
      "❤️ reaction",
      "🎉 reaction",
      "Add reaction",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "😂 reaction" }));
    expect(toggle).toHaveBeenCalledWith("t1", "tok-t1", "😂");
  });

  it("the collapsed bar stays on one row", () => {
    const { reactions } = stub({ t1: { live: true, emojis: ["😂"] } });
    const msgs = [answer("t1", "Hello.")];
    renderList(msgs, reactions, { mode: "floating" });
    const count = () =>
      within(screen.getByRole("group", { name: "Reactions" })).getAllByRole(
        "button",
        { name: /^(?!Add reaction).* reaction$/ },
      ).length;
    // the selected chip first, then only as many quick chips as fit beside the add button
    expect(count()).toBe(4);
    const first = within(
      screen.getByRole("group", { name: "Reactions" }),
    ).getAllByRole("button")[0]!;
    expect(first.getAttribute("aria-label")).toBe("😂 reaction");
    const bar = () => screen.getByRole("group", { name: "Reactions" });
    expect(bar().className).toContain("flex-nowrap");
    expect(bar().className).not.toContain("flex-wrap");
    cleanup();
    // at the cap: five selected chips and the disabled add button stay on one row
    const capped = stub({
      t1: { live: true, emojis: ["👍", "😂", "😮", "❤️", "🎉"] },
    });
    renderList(msgs, capped.reactions, { mode: "floating" });
    expect(count()).toBe(5);
    expect(screen.getByRole("button", { name: "Add reaction" })).toBeTruthy();
    expect(bar().className).toContain("flex-nowrap");
    cleanup();
    renderList(msgs, reactions, { mode: "offcanvas" });
    expect(bar().className).not.toContain("flex-nowrap");
    expect(count()).toBe(6);
    cleanup();
    renderList(msgs, reactions, { mode: "fullscreen" });
    expect(count()).toBe(6);
  });

  it("the picker opens end-aligned inside the chat panel", async () => {
    const { reactions } = stub({ t1: { live: true } });
    render(
      <div role="region" aria-label="Chat with Rin">
        <AssistantMessageList
          messages={[answer("t1", "Hello.")]}
          reactions={reactions}
          quick={QUICK}
          onPurpose={() => {}}
          onChoice={() => {}}
          onSomethingElse={() => {}}
        />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add reaction" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Add a reaction",
    });
    expect(dialog.getAttribute("data-align")).toBe("end");
    expect(within(dialog).getByTestId("picker")).toBeTruthy();
  });

  it("the latest live bar hugs its chips and aligns to the answer's end", () => {
    const { reactions } = stub({ t1: { live: true } });
    renderList([answer("t1", "Hello.")], reactions);
    const group = screen.getByRole("group", { name: "Reactions" });
    expect(group.className).toContain("ml-auto");
    expect(group.className).toContain("w-fit");
  });

  it("shows the visitor's reaction as a selected chip", () => {
    const { reactions } = stub({ t1: { live: true, emojis: ["😂"] } });
    renderList([answer("t1", "Hello.")], reactions);
    expect(
      screen
        .getByRole("button", { name: "😂 reaction" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("older answers show chips with no buttons", () => {
    const { reactions } = stub({
      t1: { live: true, emojis: ["👍"] },
      t2: { live: true },
    });
    renderList(
      [answer("t1", "First."), visitor("u2", "more"), answer("t2", "Second.")],
      reactions,
    );
    const groups = screen.getAllByRole("group", { name: "Reactions" });
    expect(groups).toHaveLength(2);
    expect(within(groups[0]!).queryAllByRole("button")).toHaveLength(0);
    expect(
      within(groups[0]!).getByRole("img", { name: "👍 reaction" }),
    ).toBeTruthy();
    expect(within(groups[1]!).getAllByRole("button").length).toBeGreaterThan(0);
  });

  it("an older answer with no reactions shows no bar", () => {
    const { reactions } = stub({ t2: { live: true } });
    renderList(
      [answer("t1", "First."), visitor("u2", "more"), answer("t2", "Second.")],
      reactions,
    );
    expect(screen.getAllByRole("group", { name: "Reactions" })).toHaveLength(1);
  });

  it("a reloaded latest answer is read-only", () => {
    const { reactions } = stub({ t1: { live: false, emojis: ["👍"] } });
    renderList([answer("t1", "Hello.")], reactions);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("img", { name: "👍 reaction" })).toBeTruthy();
  });

  it("shows no bar without a token", () => {
    // every id would be live with a reaction, so only a missing token hides the bar
    const reactions = {
      ...stub().reactions,
      get: () => ({ emojis: ["👍"], read: false, live: true }),
    } as unknown as ReturnType<typeof useReactions>;
    renderList(
      [
        {
          id: "a1",
          role: "assistant",
          parts: [{ type: "text", text: "Hello." }],
        } as UIMessage,
      ],
      reactions,
    );
    expect(screen.queryByRole("group", { name: "Reactions" })).toBeNull();
  });

  it("each chip explains what happens to it", async () => {
    const { reactions } = stub({ t1: { live: true } });
    renderList([answer("t1", "Hello.")], reactions);
    screen.getByRole("button", { name: "👍 reaction" }).focus();
    await waitFor(() =>
      expect(
        screen.getAllByText("Rates my answer. I won't ask about it.").length,
      ).toBeGreaterThan(0),
    );
    cleanup();
    const second = stub({ t1: { live: true } });
    renderList([answer("t1", "Hello.")], second.reactions);
    screen.getByRole("button", { name: "😂 reaction" }).focus();
    await waitFor(() =>
      expect(
        screen.getAllByText("I'll ask what you meant in my next reply.").length,
      ).toBeGreaterThan(0),
    );
  });

  it("a thumb with a skin tone gets the rating tooltip", async () => {
    const { reactions } = stub({ t1: { live: true, emojis: ["👍🏽"] } });
    renderList([answer("t1", "Hello.")], reactions);
    screen.getByRole("button", { name: "👍🏽 reaction" }).focus();
    await waitFor(() =>
      expect(
        screen.getAllByText("Rates my answer. I won't ask about it.").length,
      ).toBeGreaterThan(0),
    );
  });

  it("a reading splits the answer around its choices", () => {
    const { reactions } = stub({ t1: { live: true } });
    const { onChoice } = renderList(
      [
        visitor("u1", "😂"),
        answer(
          "t1",
          "You found that funny.\n\nHere is the rest of the answer.",
          reading("reading", "You found that funny."),
        ),
      ],
      reactions,
    );
    const group = screen.getByRole("group", { name: "You found that funny." });
    const head = screen
      .getAllByText("You found that funny.")
      .find((el) => !group.contains(el))!;
    const rest = screen.getByText("Here is the rest of the answer.");
    // reading line, then the choices, then the rest of the answer
    expect(
      head.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      group.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // inside one bubble
    expect(head.closest("[class*=rounded-control]")).toBe(
      rest.closest("[class*=rounded-control]"),
    );
    expect(
      within(group).queryByRole("button", { name: "Something else" }),
    ).toBeNull();
    fireEvent.click(
      within(group).getByRole("button", { name: "That was too long" }),
    );
    expect(onChoice).toHaveBeenCalledWith({
      text: "That was too long",
      tone: "cool",
    });
    expect(within(group).getByText("YOU CHOSE")).toBeTruthy();
    // chosen state: the other choice disables
    expect(
      (
        within(group).getByRole("button", {
          name: "That was funny",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      within(group)
        .getByRole("button", { name: "That was too long" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("while Rin is streaming the reading's choices are disabled", () => {
    const { reactions } = stub({ t1: { live: true } });
    const { onChoice } = renderList(
      [visitor("u1", "😂"), answer("t1", "A.\n\nB.", reading("reading", "A."))],
      reactions,
      { disabled: true },
    );
    const buttons = screen.getAllByRole("button", {
      name: /That was funny|That was too long/,
    }) as HTMLButtonElement[];
    expect(buttons).toHaveLength(2);
    expect(buttons.every((b) => b.disabled)).toBe(true);
    fireEvent.click(buttons[0]!);
    expect(onChoice).not.toHaveBeenCalled();
  });

  it("a reloaded latest answer shows its reading's choices read-only", () => {
    // reloaded: neither the read answer nor this one is live
    const { reactions } = stub({ t1: { live: false } });
    const { onChoice, onSomethingElse } = renderList(
      [
        visitor("u1", "😂"),
        answer("t1", "A.\n\nB.", reading("no_reading", "A.")),
      ],
      reactions,
    );
    const buttons = screen.getAllByRole("button", {
      name: /That was funny|That was too long|Something else/,
    }) as HTMLButtonElement[];
    expect(buttons).toHaveLength(3);
    expect(buttons.every((b) => b.disabled)).toBe(true);
    for (const b of buttons) fireEvent.click(b);
    expect(onChoice).not.toHaveBeenCalled();
    expect(onSomethingElse).not.toHaveBeenCalled();
    expect(reactions.confirm).not.toHaveBeenCalled();
  });

  it("a reading on an older answer shows no choices", () => {
    const { reactions } = stub({ t1: { live: true } });
    renderList(
      [
        answer("t1", "A.\n\nB.", reading("reading", "A.")),
        visitor("u2", "next"),
        answer("t2", "Newer."),
      ],
      reactions,
    );
    expect(screen.queryByRole("button", { name: "That was funny" })).toBeNull();
  });

  it("no_reading adds Something else", () => {
    const { reactions } = stub({ t1: { live: true } });
    const { onSomethingElse, onChoice } = renderList(
      [answer("t1", "Here is an answer.", reading("no_reading", null))],
      reactions,
    );
    const buttons = screen
      .getAllByRole("button", { name: /That was|Something else/ })
      .map((b) => b.textContent);
    expect(buttons).toEqual([
      "That was funny",
      "That was too long",
      "Something else",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Something else" }));
    expect(onSomethingElse).toHaveBeenCalledTimes(1);
    expect(onChoice).not.toHaveBeenCalled();
  });

  it("in a streak the choices follow Rin's question", () => {
    const { reactions } = stub({ t1: { live: true } });
    renderList(
      [
        visitor("u1", "😂"),
        answer("t1", "Which did you mean?", reading("no_reading", null)),
      ],
      reactions,
    );
    const question = screen.getByText("Which did you mean?");
    const group = screen.getByRole("group", { name: "Reaction meanings" });
    expect(
      question.compareDocumentPosition(group) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(group.querySelector("p")).toBeNull();
  });

  it("a single emoji renders as the big emoji", () => {
    const { reactions } = stub();
    renderList([visitor("u1", "😂")], reactions);
    const emoji = screen.getByRole("img", { name: "Sent 😂" });
    const bubble = emoji.parentElement!;
    expect(bubble.className).toContain("bg-transparent");
    expect(bubble.className).toContain("text-5xl");
    expect(bubble.className).not.toContain("bg-state");
  });

  it("two emojis render as a normal bubble", () => {
    const { reactions } = stub();
    renderList([visitor("u1", "😂😂")], reactions);
    expect(screen.queryByRole("img", { name: /Sent/ })).toBeNull();
    const bubble = screen
      .getByText("😂😂")
      .closest("[class*=rounded-control]")!;
    expect(bubble.className).toContain("bg-state");
  });

  it("Rin's reaction is labelled and right-aligned", () => {
    const { reactions } = stub();
    renderList(
      [
        visitor("u1", "😂"),
        {
          id: "a1",
          role: "assistant",
          parts: [
            { type: "text", text: "Glad that landed." },
            { type: "data-rin-reaction", data: { emoji: "👍" } },
          ],
        } as UIMessage,
      ],
      reactions,
    );
    const wrap = screen.getByRole("img", { name: "Rin reacted 👍" });
    expect(wrap.className).toContain("justify-end");
    expect(wrap.textContent).toContain("Rin reacted");
    expect(screen.getByText("Rin reacted").className).toContain(
      "text-muted-foreground",
    );
    // one non-interactive, unselected chip
    expect(within(wrap).queryAllByRole("button")).toHaveLength(0);
    const chip = within(wrap).getByText("👍").parentElement!;
    expect(chip.className).toContain("border-rule");
    expect(chip.className).not.toContain("bg-signal-faint");
    // sits under the visitor's message, not in Rin's answer
    const userContent = screen
      .getByRole("img", { name: "Sent 😂" })
      .closest("div[class*=items-end]")!;
    expect(userContent.contains(wrap)).toBe(true);
  });
});
