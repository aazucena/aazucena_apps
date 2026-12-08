"use client";

import * as React from "react";
import type { UIMessage } from "ai";
import type { KeeperPart } from "~/lib/utils/chat/keeper-parts";

interface AssistantKeeperPartsProps {
  parts: UIMessage["parts"];
  isLatest: boolean;
  onPurpose: (question: string, purpose: string) => void;
  /** Flag quotes the message text had no match for. When omitted, every flag shows as a note. */
  unmatched?: string[];
  /** True while a reply streams: the buttons stay visible but can't be pressed. */
  disabled?: boolean;
}

const NOTE = "mt-1 font-mono text-[10px] text-muted-foreground";

export function AssistantKeeperParts({
  parts,
  isLatest,
  onPurpose,
  unmatched,
  disabled,
}: AssistantKeeperPartsProps) {
  const keeper = (parts as { type: string }[]).filter(
    (p): p is KeeperPart =>
      p.type === "data-purposes" ||
      p.type === "data-flag" ||
      p.type === "data-unchecked",
  );
  const flags =
    unmatched ??
    keeper.flatMap((p) => (p.type === "data-flag" ? [p.data.quote] : []));
  const unchecked = keeper.some((p) => p.type === "data-unchecked");
  const purposes = keeper.find((p) => p.type === "data-purposes");

  return (
    <>
      {flags.map((quote, i) => (
        <p key={`flag-${i}`} className={NOTE}>
          {`Not in the record: "${quote}"`}
        </p>
      ))}
      {unchecked && <p className={NOTE}>Not checked against the record.</p>}
      {isLatest && purposes?.type === "data-purposes" && (
        <div className="mt-2">
          <p className="text-xs text-muted-foreground">
            I can answer this a few ways. Which do you mean?
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {purposes.data.purposes.map((purpose) => (
              <button
                key={purpose}
                type="button"
                disabled={disabled}
                onClick={() => onPurpose(purposes.data.question, purpose)}
                className="rounded-control border border-rule bg-state px-2 py-1 text-xs text-signal hover:border-signal focus-visible:outline-2 focus-visible:outline-signal"
              >
                {purpose}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
