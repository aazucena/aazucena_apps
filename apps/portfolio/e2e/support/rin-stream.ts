import type { Page, Route } from "@playwright/test";

/**
 * One chunk of the AI SDK UI message stream, in the shape the default engine path of
 * `/api/brain` writes it (`createUIMessageStream` in `src/pages/api/brain.ts`): no
 * `start` or `finish`, an `id` on every data part.
 */
export type UiChunk =
  | { type: "text-start"; id: string }
  | { type: "text-delta"; id: string; delta: string }
  | { type: "text-end"; id: string }
  | {
      type: "data-trajectory";
      id: string;
      data: { trajectoryId: string; reactionToken: string };
    }
  | {
      type: "data-reaction-reading";
      id: string;
      data: {
        trajectoryId: string | null;
        reactionToken: string | null;
        mode: "reading" | "no_reading";
        reading: string | null;
        meanings: Array<{ text: string; tone: string }>;
      };
    };

/** The browser-facing stream: `data: <json>` per chunk, then `data: [DONE]`. */
export function uiStream(parts: UiChunk[]): string {
  return [
    ...parts.map((p) => `data: ${JSON.stringify(p)}\n\n`),
    "data: [DONE]\n\n",
  ].join("");
}

export interface AnswerOptions {
  trajectoryId?: string;
  reactionToken?: string;
  /** Chunks written before the text, such as `data-reaction-reading` (the brain emits it before the text). */
  before?: UiChunk[];
}

let textCounter = 0;

/** A whole answer: the text, then the trajectory part when `trajectoryId` is given. */
export function answer(text: string, opts: AnswerOptions = {}): UiChunk[] {
  textCounter += 1;
  const id = `t${textCounter}`;
  const chunks: UiChunk[] = [
    ...(opts.before ?? []),
    { type: "text-start", id },
    { type: "text-delta", id, delta: text },
    { type: "text-end", id },
  ];
  if (opts.trajectoryId) {
    chunks.push({
      type: "data-trajectory",
      id: `d${textCounter}`,
      data: {
        trajectoryId: opts.trajectoryId,
        reactionToken: opts.reactionToken ?? "tok_e2e",
      },
    });
  }
  return chunks;
}

/** A request body the chat sent, parsed. */
export type ChatBody = {
  messages: Array<{
    role: string;
    parts: Array<{ type: string; text?: string }>;
  }>;
  reaction?: {
    trajectoryId: string;
    reactionToken: string;
    emojis: string[];
    answerExcerpt: string;
  };
  context?: string;
  readingSettled?: boolean;
};

export interface RinMock {
  bodies: ChatBody[];
}

/**
 * Answers `/api/brain` and `/api/chat` with a UI message stream. `reply` is one
 * chunk list, or a function of the request body (and its 0-based index) that
 * returns one. Returning a number answers with that HTTP error status.
 */
export async function mockRin(
  page: Page,
  reply: UiChunk[] | ((body: ChatBody, index: number) => UiChunk[] | number),
): Promise<RinMock> {
  const mock: RinMock = { bodies: [] };
  const handler = async (route: Route) => {
    const body = route.request().postDataJSON() as ChatBody;
    const index = mock.bodies.push(body) - 1;
    const result = typeof reply === "function" ? reply(body, index) : reply;
    if (typeof result === "number") {
      await route.fulfill({
        status: result,
        contentType: "application/json",
        body: "{}",
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: {
        "content-type": "text/event-stream",
        "x-vercel-ai-ui-message-stream": "v1",
        "cache-control": "no-cache",
      },
      body: uiStream(result),
    });
  };
  await page.route("**/api/brain", handler);
  await page.route("**/api/chat", handler);
  return mock;
}

export interface ReactionCall {
  path: "reaction" | "confirm";
  body: Record<string, unknown>;
}

export interface ReactionsMock {
  calls: ReactionCall[];
}

/** Answers the reaction routes like the engine does: `{ emojis, visitor_score }`, and the quick row from `top`. */
export async function mockReactions(page: Page): Promise<ReactionsMock> {
  const mock: ReactionsMock = { calls: [] };
  const held = new Set<string>();
  await page.route("**/api/reaction", async (route) => {
    const body = route.request().postDataJSON() as {
      emoji: string;
      action: string;
    };
    mock.calls.push({ path: "reaction", body });
    if (body.action === "add") held.add(body.emoji);
    else held.delete(body.emoji);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ emojis: [...held], visitor_score: 0 }),
    });
  });
  await page.route("**/api/reaction/confirm", async (route) => {
    mock.calls.push({
      path: "confirm",
      body: route.request().postDataJSON() as Record<string, unknown>,
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ emojis: [...held], visitor_score: 0 }),
    });
  });
  await page.route("**/api/reaction/top", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ quick: ["👍", "👎", "🤔", "💡", "😂", "❤️"] }),
    }),
  );
  return mock;
}
