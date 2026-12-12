"use client";

import * as React from "react";
import { applyLocal, type ReactionAction } from "./reaction-state";

export const VISITOR_KEY = "rin-visitor-id";
export const REACTIONS_KEY = "rin-reactions";

/** `live` is not stored: get() reports it from the answers marked live in this tab. */
export type ReactionEntry = { emojis: string[]; read: boolean; live: boolean };
type StoredEntry = Omit<ReactionEntry, "live">;
type Store = Record<string, StoredEntry>;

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

/** Entries restored from storage carry no liveness: they belong to an earlier page load. */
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
      };
    }
    return store;
  } catch {
    return {};
  }
}

type PendingOp = { emoji: string; action: ReactionAction; readBefore: boolean };
type Queue = {
  confirmed: string[];
  pending: PendingOp[];
  chain: Promise<void>;
};

/** The list the visitor sees: what the engine holds with the waiting changes applied in order. */
function replay(q: Queue): string[] {
  return q.pending.reduce((list, op) => {
    const r = applyLocal(list, op.emoji, op.action);
    return r === "cap" ? list : r;
  }, q.confirmed);
}

const EMPTY: StoredEntry = { emojis: [], read: false };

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
  const [versionState, setVersion] = React.useState(0);
  const [lastError, setLastError] = React.useState<string | null>(null);
  // answers whose data-trajectory arrived in this tab; only these accept changes
  const liveIds = React.useRef<Set<string>>(new Set());

  /** The chat calls this for each answer that streamed in during this session, never for restored history. */
  const markLive = React.useCallback((trajectoryId: string) => {
    if (liveIds.current.has(trajectoryId)) return;
    liveIds.current.add(trajectoryId);
    // re-render consumers, so a fresh answer shows its reaction bar at once
    setVersion((v) => v + 1);
  }, []);

  const commit = React.useCallback((next: Store) => {
    storeRef.current = next;
    writeStorage(REACTIONS_KEY, JSON.stringify(next));
    setVersion((v) => v + 1);
  }, []);

  const get = React.useCallback(
    (trajectoryId: string): ReactionEntry => ({
      ...(storeRef.current![trajectoryId] ?? EMPTY),
      // one source of liveness: an answer is live only when markLive saw it in this tab
      live: liveIds.current.has(trajectoryId),
    }),
    [],
  );

  // Per answer: what the engine holds (`confirmed`), the changes still in flight or waiting (`pending`),
  // and a chain that sends them one at a time, so the engine sees them in the order the visitor made them.
  const queues = React.useRef<Record<string, Queue>>({});
  const queueFor = (trajectoryId: string): Queue =>
    (queues.current[trajectoryId] ??= {
      confirmed: [...(storeRef.current![trajectoryId]?.emojis ?? [])],
      pending: [],
      chain: Promise.resolve(),
    });

  /**
   * Adds or removes one emoji at once and asks the engine. Requests for one answer run in order.
   * A refusal drops only that change: the list is rebuilt from what the engine holds plus the
   * changes still waiting, so a thumb that replaced another thumb is rebuilt by the same rules.
   */
  const toggle = React.useCallback(
    (
      trajectoryId: string,
      token: string,
      emoji: string,
      action?: ReactionAction,
    ): Promise<void> => {
      if (!liveIds.current.has(trajectoryId)) {
        setLastError("NOT_LIVE");
        return Promise.resolve();
      }
      const q = queueFor(trajectoryId);
      const before = storeRef.current![trajectoryId];
      const current = replay(q);
      const act: ReactionAction =
        action ?? (current.includes(emoji) ? "remove" : "add");
      const next = applyLocal(current, emoji, act);
      if (next === "cap") {
        setLastError("CAP");
        return Promise.resolve();
      }
      if (next.join("\u0000") === current.join("\u0000"))
        return Promise.resolve();
      const op: PendingOp = {
        emoji,
        action: act,
        readBefore: before?.read ?? false,
      };
      q.pending.push(op);
      commit({
        ...storeRef.current!,
        [trajectoryId]: { emojis: next, read: false },
      });
      const run = async () => {
        const error = await post("/api/reaction", {
          trajectoryId,
          reactionToken: token,
          visitorId,
          emoji,
          action: act,
        });
        q.pending = q.pending.filter((o) => o !== op);
        if (!error) {
          const done = applyLocal(q.confirmed, emoji, act);
          if (done !== "cap") q.confirmed = done;
        }
        setLastError(error);
        if (error) {
          const now = storeRef.current![trajectoryId];
          commit({
            ...storeRef.current!,
            [trajectoryId]: {
              emojis: replay(q),
              read: q.pending.length ? (now?.read ?? false) : op.readBefore,
            },
          });
        }
      };
      q.chain = q.chain.then(run);
      return q.chain;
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

  return React.useMemo(
    () => ({ visitorId, get, toggle, markRead, confirm, markLive, lastError }),
    // the store version is a dependency so consumers see new entries
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      visitorId,
      get,
      toggle,
      markRead,
      confirm,
      markLive,
      lastError,
      versionState,
    ],
  );
}
