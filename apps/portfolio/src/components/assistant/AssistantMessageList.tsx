"use client";

import * as React from "react";
import { ChatMessage, ChatAvatar, ChatContent, ChatBubble } from "@aazucena/ui";
import { cn } from "@aazucena/utils";
import type { UIMessage } from "ai";
import { getToolOutput, renderMarkdown } from "./utils";
import { rinAvatarIcon } from "./RinMark";
import { markFlaggedClaims } from "./keeper-marks";
import { AssistantKeeperParts } from "./AssistantKeeperParts";
import {
  AssistantReactionBar,
  AssistantReadingPrompt,
  RinReaction,
  splitReading,
  type Reactions,
} from "./AssistantReactions";
import { bigEmoji } from "./reaction-state";
import type { ReactionMeaning } from "~/lib/utils/chat/reaction-parts";

interface AssistantMessageListProps {
  messages: UIMessage[];
  onPurpose: (question: string, purpose: string) => void;
  reactions: Reactions;
  quick: string[];
  onChoice: (meaning: ReactionMeaning) => void;
  onSomethingElse: () => void;
  /** The panel mode; the floating panel is narrow, so its reaction bar keeps to one row. */
  mode?: "floating" | "offcanvas" | "fullscreen";
  disabled?: boolean;
}

const MARKDOWN =
  "text-xs [&_a]:text-signal [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[10px] [&_em]:text-muted-foreground [&_li]:mb-0.5 [&_li]:text-xs [&_ol]:mb-1.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:text-xs [&_p]:mb-1.5 [&_p]:text-xs [&_p]:last:mb-0 [&_strong]:font-semibold [&_ul]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:text-xs";

const findPart = (m: UIMessage | undefined, type: string): any =>
  (m?.parts ?? []).find((p: any) => p.type === type);

export function AssistantMessageList({
  messages,
  onPurpose,
  reactions,
  quick,
  onChoice,
  onSomethingElse,
  mode,
  disabled,
}: AssistantMessageListProps) {
  const lastId = messages.at(-1)?.id;
  // the newest answer that carries a reaction token takes reactions; older ones are read-only
  const latestAnswerId = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && findPart(m, "data-trajectory"))?.id;
  return (
    <>
      {messages.map((msg, msgIdx) => {
        const isUser = msg.role === "user";
        const parts = msg.parts ?? [];
        const hasVisibleParts = parts.some(
          (p: any) =>
            p.type === "text" ||
            p.type === "data-purposes" ||
            p.type === "data-flag" ||
            p.type === "data-unchecked" ||
            getToolOutput<{ success: boolean }>(p, "submit_contact_form")
              ?.success === true,
        );
        if (!hasVisibleParts) return null;
        const quotes = isUser
          ? []
          : parts.flatMap((p: any) =>
              p.type === "data-flag" ? [p.data.quote as string] : [],
            );
        // Quotes are matched against the first text part's rendered HTML.
        const firstTextIdx = parts.findIndex((p: any) => p.type === "text");
        let unmatched: string[] = quotes;
        let markedHtml: string | undefined;
        let restHtml: string | undefined;
        // a reading splits the first text at its first blank line, with the choices between
        const readingPart = isUser
          ? undefined
          : findPart(msg, "data-reaction-reading");
        const isLatestAnswer = msg.id === latestAnswerId;
        const splitAt =
          readingPart?.data.mode === "reading" && firstTextIdx !== -1;
        const split = splitAt
          ? splitReading((parts[firstTextIdx] as any).text)
          : null;
        if (!isUser && firstTextIdx !== -1) {
          const text = (parts[firstTextIdx] as any).text as string;
          const marked = markFlaggedClaims(
            renderMarkdown(split ? split.head : text),
            quotes,
          );
          markedHtml = marked.html;
          unmatched = marked.unmatched;
          if (split && split.rest) {
            const second = markFlaggedClaims(
              renderMarkdown(split.rest),
              marked.unmatched,
            );
            restHtml = second.html;
            unmatched = second.unmatched;
          }
        }
        const trajectory = isUser
          ? undefined
          : findPart(msg, "data-trajectory");
        // Rin's reaction to a visitor emoji sits under that visitor message
        const next = messages[msgIdx + 1];
        const rinReaction =
          isUser && next?.role === "assistant"
            ? findPart(next, "data-rin-reaction")
            : undefined;
        return (
          <ChatMessage key={msg.id} role={msg.role as "user" | "assistant"}>
            {!isUser && <ChatAvatar variant="ai" icon={rinAvatarIcon} />}
            <ChatContent role={msg.role as "user" | "assistant"}>
              {parts.map((part: any, i: number) => {
                if (part.type === "tool-set_emotion") {
                  return null;
                }
                if (part.type === "text") {
                  const big = isUser ? bigEmoji(part.text) : null;
                  if (big) {
                    return (
                      <ChatBubble key={i} variant="emoji" role="user">
                        <span role="img" aria-label={`Sent ${big}`}>
                          {big}
                        </span>
                      </ChatBubble>
                    );
                  }
                  const showPrompt =
                    !isUser &&
                    i === firstTextIdx &&
                    readingPart &&
                    isLatestAnswer &&
                    msg.id === lastId;
                  // A reloaded answer's trajectories are not live: its prompt shows, read-only.
                  const promptIds = [
                    readingPart?.data.trajectoryId,
                    trajectory?.data.trajectoryId,
                  ].filter((id): id is string => !!id);
                  const promptLive = promptIds.every(
                    (id) => reactions.get(id).live,
                  );
                  const prompt = showPrompt ? (
                    <AssistantReadingPrompt
                      reading={readingPart.data.reading ?? split?.head ?? ""}
                      mode={readingPart.data.mode}
                      meanings={readingPart.data.meanings}
                      onChoice={onChoice}
                      onSomethingElse={onSomethingElse}
                      disabled={disabled || !promptLive}
                    />
                  ) : null;
                  const html = (h: string) => (
                    // Content from Claude via controlled Vercel AI Gateway.
                    // renderMarkdown shows raw HTML as text.
                    <div
                      className={MARKDOWN}
                      dangerouslySetInnerHTML={{ __html: h }}
                    />
                  );
                  return (
                    <ChatBubble
                      key={i}
                      variant={isUser ? "muted" : "default"}
                      role={msg.role as "user" | "assistant"}
                      className={cn(
                        "rounded-control p-3 font-sans text-xs",
                        isUser && "bg-state",
                      )}
                    >
                      {isUser ? (
                        <span>{part.text}</span>
                      ) : (
                        <>
                          {html(
                            i === firstTextIdx && markedHtml !== undefined
                              ? markedHtml
                              : renderMarkdown(part.text),
                          )}
                          {prompt}
                          {i === firstTextIdx && restHtml
                            ? html(restHtml)
                            : null}
                        </>
                      )}
                    </ChatBubble>
                  );
                }
                if (
                  getToolOutput<{ success: boolean }>(
                    part,
                    "submit_contact_form",
                  )?.success === true
                ) {
                  return (
                    <p
                      key={i}
                      className="mt-1 font-mono text-[10px] text-success"
                    >
                      OK Message sent to Aldrin.
                    </p>
                  );
                }
                return null;
              })}
              {rinReaction && <RinReaction emoji={rinReaction.data.emoji} />}
              {trajectory && (
                <AssistantReactionBar
                  trajectoryId={trajectory.data.trajectoryId}
                  reactionToken={trajectory.data.reactionToken}
                  reactions={reactions}
                  quick={quick}
                  isLatest={isLatestAnswer}
                  mode={mode}
                />
              )}
              {!isUser && (
                <AssistantKeeperParts
                  parts={parts}
                  unmatched={unmatched}
                  isLatest={msg.id === lastId}
                  onPurpose={onPurpose}
                  disabled={disabled}
                />
              )}
            </ChatContent>
          </ChatMessage>
        );
      })}
    </>
  );
}
