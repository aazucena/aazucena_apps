"use client";

import * as React from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  STORAGE_KEY,
  LOADING_STATUSES,
  POPOVER_SHOWN_KEY,
  TRANSPARENCY_KEY,
  MAX_INPUT_WORDS,
  countWords,
} from "./constants";
import { MAX_MESSAGE_CHARS } from "~/lib/utils/chat/limits";
import { getToolOutput, loadPersistedMessages, retryLast } from "./utils";
import type { RinEmotion } from "~/lib/utils/chat/tools/set-emotion";
import type { RinBehavior } from "@aazucena/constants";
import type { UIMessage } from "ai";
import { useReactions } from "./useReactions";
import { emojiOnly, emojiStreak, excerpt, isThumb } from "./reaction-state";
import { isReactionEmoji, quickRow } from "~/lib/utils/chat/reaction-parts";
import type {
  ReactionContext,
  ReactionMeaning,
} from "~/lib/utils/chat/reaction-parts";

export type { RinEmotion, RinBehavior };
export type ChatMode = "floating" | "offcanvas" | "fullscreen";

type AnyPart = { type?: string; data?: any; text?: string };

const partsOf = (m: UIMessage): AnyPart[] => (m.parts ?? []) as AnyPart[];
const findPart = (m: UIMessage | undefined, type: string) =>
  m ? partsOf(m).find((p) => p.type === type) : undefined;
const textOf = (m: UIMessage): string =>
  partsOf(m)
    .filter((p) => p.type === "text")
    .map((p) => p.text ?? "")
    .join("\n");

export function useAssistantChat() {
  const [isOpen, setIsOpen] = React.useState(false);
  const [chatMode, setChatMode] = React.useState<ChatMode>("floating");
  const [input, setInput] = React.useState("");
  const [clearDialogOpen, setClearDialogOpen] = React.useState(false);
  const [loreDialogOpen, setLoreDialogOpen] = React.useState(false);
  const [dropdownOpen, setDropdownOpen] = React.useState(false);
  const [loadingStatusIdx, setLoadingStatusIdx] = React.useState(0);
  const [transparencyOpen, setTransparencyOpen] = React.useState<boolean>(
    () => {
      if (typeof window === "undefined") return false;
      return localStorage.getItem(TRANSPARENCY_KEY) !== "true";
    },
  );
  const [popoverVisible, setPopoverVisible] = React.useState(false);
  const feedRef = React.useRef<HTMLDivElement | null>(null);

  const pathname =
    typeof window !== "undefined" ? window.location.pathname : "/";

  // Switch to /api/brain (LangGraph) when PUBLIC_USE_BRAIN_ENDPOINT is set.
  // /api/chat (AI SDK direct) is the default. /api/brain falls back to the same
  // chat stream on the server when the engine fails before its first word.
  const chatApi =
    import.meta.env.PUBLIC_USE_BRAIN_ENDPOINT === "true"
      ? "/api/brain"
      : "/api/chat";

  const {
    messages,
    sendMessage,
    status,
    setMessages,
    regenerate,
    clearError,
    stop,
  } = useChat({
    transport: new DefaultChatTransport({
      api: chatApi,
      body: { pathname },
    }),
    messages: loadPersistedMessages(),
  });

  const isLoading = status === "streaming" || status === "submitted";

  const reactions = useReactions();
  const [quick, setQuick] = React.useState<string[]>(() => quickRow([]));
  const composerRef = React.useRef<HTMLTextAreaElement | null>(null);
  // answers that were already on the page at load: their reactions are never sent
  const reloadedIds = React.useRef<Set<string> | null>(null);
  if (reloadedIds.current === null)
    reloadedIds.current = new Set(messages.map((m) => m.id));
  // register answers that arrived in this tab; history restored from storage never becomes live
  React.useEffect(() => {
    for (const m of messages) {
      if (m.role !== "assistant" || reloadedIds.current!.has(m.id)) continue;
      const traj = findPart(m, "data-trajectory")?.data;
      if (traj?.trajectoryId) reactions.markLive(traj.trajectoryId);
    }
  }, [messages, reactions]);
  // the answer whose reactions went out with the last message, read once Rin's reading arrives
  const pendingRead = React.useRef<{ id: string; sentAt: number } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/reaction/top")
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { quick?: unknown } | null) => {
        if (
          !cancelled &&
          Array.isArray(json?.quick) &&
          json.quick.every((e: unknown) => typeof e === "string")
        )
          setQuick(json.quick as string[]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Reactions count as read only when Rin's reply carries a reading; a purpose question leaves them unread.
  React.useEffect(() => {
    const pending = pendingRead.current;
    if (!pending) return;
    // the reading must come from a reply after the send, not from an earlier answer
    if (messages.length - 1 <= pending.sentAt) return;
    const last = messages[messages.length - 1];
    if (last?.role === "assistant" && findPart(last, "data-reaction-reading")) {
      pendingRead.current = null;
      reactions.markRead(pending.id);
    }
  }, [messages, reactions]);

  /** The unread, non-thumb emojis of the newest live answer that has any, with that answer's excerpt. */
  function pendingReaction(): ReactionContext | undefined {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.role !== "assistant") continue;
      const traj = findPart(m, "data-trajectory")?.data as
        { trajectoryId: string; reactionToken: string } | undefined;
      if (!traj) continue;
      const entry = reactions.get(traj.trajectoryId);
      if (!entry.live || entry.read) continue;
      // Only emojis the engine's rule accepts: one it refuses never rides in the body.
      const emojis = entry.emojis.filter(
        (e) => !isThumb(e) && isReactionEmoji(e),
      );
      if (!emojis.length) continue;
      return {
        trajectoryId: traj.trajectoryId,
        reactionToken: traj.reactionToken,
        emojis,
        answerExcerpt: excerpt(textOf(m)),
      };
    }
    return undefined;
  }

  /** Sends one visitor message with the reaction, writing context and reading state the engine expects. */
  function send(
    text: string,
    opts: { statedPurpose?: string; readingSettled?: boolean } = {},
  ) {
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant");
    const emojis = emojiOnly(text);
    if (
      emojis &&
      lastAssistant &&
      !reloadedIds.current!.has(lastAssistant.id)
    ) {
      const traj = findPart(lastAssistant, "data-trajectory")?.data;
      if (traj)
        for (const e of emojis.filter(isReactionEmoji))
          void reactions.toggle(
            traj.trajectoryId,
            traj.reactionToken,
            e,
            "add",
          );
    }
    const reaction = pendingReaction();
    pendingRead.current = reaction
      ? { id: reaction.trajectoryId, sentAt: messages.length }
      : null;
    const userTexts = [...messages.filter((m) => m.role === "user"), null].map(
      (m) => (m ? textOf(m) : text),
    );
    const hadReading = !!findPart(lastAssistant, "data-reaction-reading");
    const readingSettled = opts.readingSettled ?? (hadReading && !emojis);
    sendMessage(
      { text },
      {
        body: {
          pathname,
          ...(opts.statedPurpose ? { statedPurpose: opts.statedPurpose } : {}),
          ...(reaction ? { reaction } : {}),
          context: emojiStreak(userTexts) ? "emoji_only" : "worded",
          readingSettled,
        },
      },
    );
  }

  /** The visitor picked one of Rin's guessed meanings: record it, then say it as their message. */
  async function answerWithChoice(meaning: ReactionMeaning) {
    const last = [...messages].reverse().find((m) => m.role === "assistant");
    const reading = findPart(last, "data-reaction-reading")?.data as
      { trajectoryId: string | null; reactionToken: string | null } | undefined;
    if (reading?.trajectoryId && reading.reactionToken)
      await reactions.confirm(
        reading.trajectoryId,
        reading.reactionToken,
        meaning.text,
        meaning.tone,
      );
    send(meaning.text, { readingSettled: true });
  }

  function answerWithSomethingElse() {
    composerRef.current?.focus();
  }

  const [behavior, setBehavior] = React.useState<RinBehavior>("idle");

  // Derive current emotion from the last assistant message's set_emotion tool result.
  // Forces "thinking" while streaming so the emote updates before text arrives.
  // Forces "sad" on error so Rin looks apologetic rather than blank.
  const currentEmotion = React.useMemo((): RinEmotion => {
    if (status === "error") return "sad";
    if (isLoading) return "thinking";
    const lastAssistant = [...messages]
      .reverse()
      .find((m) => m.role === "assistant");
    if (!lastAssistant) return "idle";
    for (const part of lastAssistant.parts ?? []) {
      const output = getToolOutput<{ emotion: RinEmotion }>(
        part,
        "set_emotion",
      );
      if (output) return output.emotion;
    }
    for (const part of (lastAssistant.parts ?? []) as AnyPart[]) {
      if (part.type === "data-emotion" && part.data?.emotion)
        return part.data.emotion as RinEmotion;
    }
    return "idle";
  }, [messages, isLoading, status]);

  const deferredInput = React.useDeferredValue(input);
  const wordCount = countWords(deferredInput);
  const charCount = deferredInput.trim().length;
  const isOverCharLimit = charCount > MAX_MESSAGE_CHARS;
  const isOverWordLimit = wordCount > MAX_INPUT_WORDS || isOverCharLimit;

  React.useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // storage quota exceeded — silently ignore
    }
  }, [messages]);

  React.useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages]);

  React.useEffect(() => {
    if (!isLoading) {
      setLoadingStatusIdx(0);
      return;
    }
    const id = setInterval(() => {
      setLoadingStatusIdx((s) => (s + 1) % LOADING_STATUSES.length);
    }, 2000);
    return () => clearInterval(id);
  }, [isLoading]);

  // Derive behavior from AI SDK status + input. The 300ms tail on idle keeps
  // the responding animation running until the last token renders.
  React.useEffect(() => {
    if (status === "streaming") {
      setBehavior("responding");
      return;
    }
    if (status === "submitted") {
      setBehavior("thinking");
      return;
    }
    if (status === "error") {
      setBehavior("error");
      return;
    }
    if (input.length > 0) {
      setBehavior("listening");
      return;
    }
    const t = setTimeout(() => setBehavior("idle"), 300);
    return () => clearTimeout(t);
  }, [status, input]);

  // Reset to floating mode whenever the chat is closed
  React.useEffect(() => {
    if (!isOpen) setChatMode("floating");
  }, [isOpen]);

  // Show popover once, 3s after first visit; auto-dismiss after 8s
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (localStorage.getItem(POPOVER_SHOWN_KEY) === "true") return;
    let dismissTimer: ReturnType<typeof setTimeout>;
    const showTimer = setTimeout(() => {
      setPopoverVisible(true);
      try {
        localStorage.setItem(POPOVER_SHOWN_KEY, "true");
      } catch {
        // ignore
      }
      dismissTimer = setTimeout(() => setPopoverVisible(false), 8000 * 8);
    }, 3000);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(dismissTimer!);
    };
  }, []);

  function handleRetry() {
    return retryLast(messages, regenerate, clearError);
  }

  function handleClear() {
    if (isLoading) {
      // a reply that is still arriving writes itself back, so clear again once it has stopped
      void stop().then(() => {
        setMessages([]);
        clearError();
      });
    }
    setMessages([]);
    clearError();
    setClearDialogOpen(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  function handleSend() {
    const text = input.trim();
    if (
      !text ||
      isLoading ||
      countWords(text) > MAX_INPUT_WORDS ||
      text.length > MAX_MESSAGE_CHARS
    )
      return;
    setInput("");
    send(text);
  }

  function askWithPurpose(question: string, purpose: string) {
    send(question, { statedPurpose: purpose });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter that confirms an IME composition (Japanese, Chinese, Korean) must not send
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleTriggerClick() {
    setPopoverVisible(false);
    setIsOpen((o) => !o);
  }

  function handleCycleMode() {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
    setChatMode((m) => {
      if (m === "floating") return isMobile ? "fullscreen" : "offcanvas";
      if (m === "offcanvas") return "fullscreen";
      return "floating";
    });
  }

  return {
    isOpen,
    setIsOpen,
    chatMode,
    input,
    setInput,
    clearDialogOpen,
    setClearDialogOpen,
    loreDialogOpen,
    setLoreDialogOpen,
    dropdownOpen,
    setDropdownOpen,
    loadingStatusIdx,
    feedRef,
    pathname,
    messages,
    sendMessage,
    askWithPurpose,
    reactions,
    quick,
    composerRef,
    answerWithChoice,
    answerWithSomethingElse,
    handleRetry,
    hasError: status === "error",
    isLoading,
    behavior,
    currentEmotion,
    wordCount,
    charCount,
    isOverCharLimit,
    isOverWordLimit,
    transparencyOpen,
    setTransparencyOpen,
    popoverVisible,
    setPopoverVisible,
    handleTriggerClick,
    handleCycleMode,
    handleClear,
    handleSend,
    handleKeyDown,
  };
}
