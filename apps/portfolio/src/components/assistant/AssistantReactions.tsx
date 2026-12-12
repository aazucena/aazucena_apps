"use client";

import * as React from "react";
import {
  ChoicePrompt,
  EmojiPicker,
  ReactionBar,
  reactionChipVariants,
} from "@aazucena/ui";
import { cn } from "@aazucena/utils";
import type { ReactionMeaning } from "~/lib/utils/chat/reaction-parts";
import { isThumb } from "./reaction-state";
import type { useReactions } from "./useReactions";

export type Reactions = ReturnType<typeof useReactions>;

const SOMETHING_ELSE = "else";

/** What a chip does, in Rin's voice: a thumb rates the answer, any other emoji brings a question. */
export function describeChip(emoji: string): string {
  return isThumb(emoji)
    ? "Rates my answer. I won't ask about it."
    : "I'll ask what you meant in my next reply.";
}

/** Splits an answer at its first blank line: the reading line, then the rest. */
export function splitReading(text: string): { head: string; rest: string } {
  const at = text.search(/\n[^\S\n]*\n/);
  if (at === -1) return { head: text, rest: "" };
  return {
    head: text.slice(0, at),
    rest: text.slice(at).replace(/^\s+/, ""),
  };
}

/** Chips (selected plus quick) that fit one row of the 320 px floating panel beside the add button. */
export const COLLAPSED_CHIPS = 4;
const PANEL = '[aria-label="Chat with Rin"]';

interface AssistantReactionBarProps {
  /** The panel mode. In `floating` the bar keeps to one row. */
  mode?: "floating" | "offcanvas" | "fullscreen";
  trajectoryId: string;
  reactionToken: string;
  reactions: Reactions;
  quick: string[];
  /** True for the newest answer. Only a live newest answer takes reactions. */
  isLatest: boolean;
}

/** The reactions under one Rin answer: a live bar on the newest, read-only chips on older ones. */
export function AssistantReactionBar({
  trajectoryId,
  reactionToken,
  reactions,
  quick,
  isLatest,
  mode,
}: AssistantReactionBarProps) {
  // the chat panel, so the picker stays inside its edges
  const [panel, setPanel] = React.useState<Element | null>(null);
  // stable, so a re-render (every streamed token) does not re-run the ref
  const bindPanel = React.useCallback(
    (el: HTMLDivElement | null) => setPanel(el?.closest(PANEL) ?? null),
    [],
  );
  const entry = reactions.get(trajectoryId);
  const list = entry.emojis.map((emoji) => ({ emoji, selected: true }));
  if (!(isLatest && entry.live)) {
    if (!list.length) return null;
    return (
      <ReactionBar
        variant="bubble"
        align="end"
        readOnly
        reactions={list}
        quick={[]}
        onToggle={() => {}}
        className="mt-1"
      />
    );
  }
  const chosen = new Set(list.map((r) => r.emoji));
  const room = Math.max(0, COLLAPSED_CHIPS - list.length);
  const row =
    mode === "floating"
      ? quick.filter((e) => !chosen.has(e)).slice(0, room)
      : quick;
  return (
    <div ref={bindPanel} className="w-full">
      <ReactionBar
        variant="bubble"
        align="end"
        reactions={list}
        quick={row}
        popoverProps={{ collisionBoundary: panel, collisionPadding: 0 }}
        describeChip={describeChip}
        onToggle={(emoji) =>
          void reactions.toggle(trajectoryId, reactionToken, emoji)
        }
        renderPicker={({ onSelect }) => (
          <EmojiPicker variant="bubble" onSelect={onSelect} />
        )}
        // 5 chips (28 px) + add button (48 px) + 6 px gaps is about 218 px, inside the floating bubble's 238 px
        className={cn("mt-1", mode === "floating" && "flex-nowrap")}
      />
    </div>
  );
}

interface AssistantReadingPromptProps {
  /** The reading line, as the group's name. */
  reading: string;
  mode: "reading" | "no_reading";
  meanings: ReactionMeaning[];
  onChoice: (meaning: ReactionMeaning) => void;
  onSomethingElse: () => void;
  /** True while a reply streams: the choices stay visible but can't be pressed. */
  disabled?: boolean;
}

/** Rin's guesses at what an emoji meant. The line above it asks the question, so the prompt has no text of its own. */
export function AssistantReadingPrompt({
  reading,
  mode,
  meanings,
  onChoice,
  onSomethingElse,
  disabled,
}: AssistantReadingPromptProps) {
  const [chosen, setChosen] = React.useState<string | undefined>();
  const choices = meanings.map((m, i) => ({ id: String(i), label: m.text }));
  if (mode === "no_reading")
    choices.push({ id: SOMETHING_ELSE, label: "Something else" });
  return (
    <ChoicePrompt
      variant="bubble"
      disabled={disabled}
      className="my-2"
      aria-label={reading || "Reaction meanings"}
      choices={choices}
      chosenId={chosen}
      onChoose={(id) => {
        setChosen(id);
        if (id === SOMETHING_ELSE) onSomethingElse();
        else onChoice(meanings[Number(id)]!);
      }}
    />
  );
}

/** Rin's own reaction to a visitor's emoji: a label and one unselected chip that is not a button. */
export function RinReaction({ emoji }: { emoji: string }) {
  return (
    <div
      role="img"
      aria-label={`Rin reacted ${emoji}`}
      className="mt-1 flex items-center justify-end gap-2"
    >
      <span className="text-xs text-muted-foreground">Rin reacted</span>
      <span className={reactionChipVariants({ selected: false, size: "sm" })}>
        <span aria-hidden="true">{emoji}</span>
      </span>
    </div>
  );
}
