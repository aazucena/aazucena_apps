"use client";

import * as React from "react";
import { applyLocal, type ReactionAction } from "./reaction-state";

export const VISITOR_KEY = "rin-visitor-id";
export const REACTIONS_KEY = "rin-reactions";

export type ReactionEntry = { emojis: string[]; read: boolean; live: boolean };
type Store = Record<string, ReactionEntry>;

/** Set when the visitor id could not be saved, so one session keeps one id. */
let sessionVisitorId: string | null = null;

/** localStorage reads and writes that never throw: private mode or quota errors fall back to memory. */
function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function loadVisitorId(): string {
  const saved = readStorage(VISITOR_KEY) ?? sessionVisitorId;
  if (saved) return saved;
  const id = crypto.randomUUID();
  if (!writeStorage(VISITOR_KEY, id)) sessionVisitorId = id;
  return id;
}

/** Entries restored from storage are never live: they belong to an earlier page load. */
function loadStore(): Store {
  const raw = readStorage(REACTIONS_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, Partial<ReactionEntry>>;
    const store: Store = {};
    for (const [id, e] of Object.entries(parsed)) {
      if (!e || !Array.isArray(e.emojis)) continue;
      store[id] = {
        emojis: e.emojis.filter((x): x is string => typeof x === "string"),
        read: e.read === true,
        live: false,
      };
    }
    return store;
  } catch {
    return {};
  }
}

const EMPTY: ReactionEntry = { emojis: [], read: false, live: false };

async function post(path: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    try {
      const json = (await res.json()) as { error?: unknown };
      if (typeof json.error === "string") return json.error;
    } catch {
      // no readable body
    }
    return `HTTP_${res.status}`;
  } catch {
    return "NETWORK";
  }
}

export function useReactions() {
  const [visitorId] = React.useState(loadVisitorId);
  const storeRef = React.useRef<Store | null>(null);
  if (storeRef.current === null) storeRef.current = loadStore();
  const [, setVersion] = React.useState(0);
  const [lastError, setLastError] = React.useState<string | null>(null);
  // answers whose data-trajectory arrived in this tab; only these accept changes
  const liveIds = React.useRef<Set<string>>(new Set());

  /** The chat calls this for each answer that streamed in during this session, never for restored history. */
  const markLive = React.useCallback((trajectoryId: string) => {
    liveIds.current.add(trajectoryId);
  }, []);

  const commit = React.useCallback((next: Store) => {
    storeRef.current = next;
    writeStorage(REACTIONS_KEY, JSON.stringify(next));
    setVersion((v) => v + 1);
  }, []);

  const get = React.useCallback(
    (trajectoryId: string): ReactionEntry =>
      storeRef.current![trajectoryId] ?? EMPTY,
    [],
  );

  /** Adds or removes one emoji at once, asks the engine, and restores the old list on any refusal. */
  const toggle = React.useCallback(
    async (
      trajectoryId: string,
      token: string,
      emoji: string,
      action?: ReactionAction,
    ): Promise<void> => {
      if (!liveIds.current.has(trajectoryId)) {
        setLastError("NOT_LIVE");
        return;
      }
      const before = storeRef.current![trajectoryId];
      const previous = before?.emojis ?? [];
      const act: ReactionAction =
        action ?? (previous.includes(emoji) ? "remove" : "add");
      const next = applyLocal(previous, emoji, act);
      if (next === "cap") {
        setLastError("CAP");
        return;
      }
      if (next === previous || next.join("\u0000") === previous.join("\u0000"))
        return;
      setLastError(null);
      commit({
        ...storeRef.current!,
        [trajectoryId]: {
          emojis: next,
          read: false,
          live: before ? before.live : true,
        },
      });
      const error = await post("/api/reaction", {
        trajectoryId,
        reactionToken: token,
        visitorId,
        emoji,
        action: act,
      });
      if (error) {
        setLastError(error);
        const now = storeRef.current![trajectoryId];
        commit({
          ...storeRef.current!,
          [trajectoryId]: {
            emojis: previous,
            read: before?.read ?? false,
            live: now?.live ?? before?.live ?? true,
          },
        });
      }
    },
    [commit, visitorId],
  );

  const markRead = React.useCallback(
    (trajectoryId: string) => {
      const entry = storeRef.current![trajectoryId];
      if (!entry || entry.read) return;
      commit({
        ...storeRef.current!,
        [trajectoryId]: { ...entry, read: true },
      });
    },
    [commit],
  );

  const confirm = React.useCallback(
    async (
      trajectoryId: string,
      token: string,
      meaning: string,
      tone: string,
    ): Promise<void> => {
      if (!liveIds.current.has(trajectoryId)) {
        setLastError("NOT_LIVE");
        return;
      }
      const error = await post("/api/reaction/confirm", {
        trajectoryId,
        reactionToken: token,
        visitorId,
        meaning,
        tone,
      });
      setLastError(error);
    },
    [visitorId],
  );

  return { visitorId, get, toggle, markRead, confirm, markLive, lastError };
}
