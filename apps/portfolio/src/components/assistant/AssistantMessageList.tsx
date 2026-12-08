"use client";

import * as React from "react";
import { ChatMessage, ChatAvatar, ChatContent, ChatBubble } from "@aazucena/ui";
import { cn } from "@aazucena/utils";
import type { UIMessage } from "ai";
import { getToolOutput, renderMarkdown } from "./utils";
import { rinAvatarIcon } from "./RinMark";
import { markFlaggedClaims } from "./keeper-marks";
import { AssistantKeeperParts } from "./AssistantKeeperParts";

interface AssistantMessageListProps {
  messages: UIMessage[];
  onPurpose: (question: string, purpose: string) => void;
  disabled?: boolean;
}

export function AssistantMessageList({
  messages,
  onPurpose,
  disabled,
}: AssistantMessageListProps) {
  const lastId = messages.at(-1)?.id;
  return (
    <>
      {messages.map((msg) => {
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
        if (!isUser && firstTextIdx !== -1) {
          const marked = markFlaggedClaims(
            renderMarkdown((parts[firstTextIdx] as any).text),
            quotes,
          );
          markedHtml = marked.html;
          unmatched = marked.unmatched;
        }
        return (
          <ChatMessage key={msg.id} role={msg.role as "user" | "assistant"}>
            {!isUser && <ChatAvatar variant="ai" icon={rinAvatarIcon} />}
            <ChatContent role={msg.role as "user" | "assistant"}>
              {parts.map((part: any, i: number) => {
                if (part.type === "tool-set_emotion") {
                  return null;
                }
                if (part.type === "text") {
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
                        // Content from Claude via controlled Vercel AI Gateway.
                        // renderMarkdown shows raw HTML as text.
                        <div
                          className="text-xs [&_a]:text-signal [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[10px] [&_em]:text-muted-foreground [&_li]:mb-0.5 [&_li]:text-xs [&_ol]:mb-1.5 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:text-xs [&_p]:mb-1.5 [&_p]:text-xs [&_p]:last:mb-0 [&_strong]:font-semibold [&_ul]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:text-xs"
                          dangerouslySetInnerHTML={{
                            __html:
                              i === firstTextIdx && markedHtml !== undefined
                                ? markedHtml
                                : renderMarkdown(part.text),
                          }}
                        />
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
