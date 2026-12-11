import type { APIRoute } from "astro";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import {
  cleanStatedPurpose,
  toKeeperPart,
} from "../../lib/utils/chat/keeper-parts";
import {
  cleanContext,
  cleanReactionContext,
  cleanReadingSettled,
  toReactionPart,
  trajectoryPart,
} from "../../lib/utils/chat/reaction-parts";
import { createRinChatStream } from "../../lib/utils/chat/rin-chat-stream";

export const prerender = false;

const INTEL_ENGINE_URL = import.meta.env.INTEL_ENGINE_URL as string | undefined;
/** The engine waits up to 10 s for the claim check; allow a little more. */
const AFTER_ANSWER_LIMIT_MS = 12_000;
const INTEL_ENGINE_KEY = import.meta.env.INTEL_ENGINE_API_KEY as
  string | undefined;

/** Parses the incoming SSE line-pair, returning the event name and data or null. */
function parseSseLine(
  eventLine: string,
  dataLine: string,
): { event: string; data: string } | null {
  if (!eventLine.startsWith("event: ") || !dataLine.startsWith("data: "))
    return null;
  return {
    event: eventLine.slice(7).trim(),
    data: dataLine.slice(6).trim(),
  };
}

export const POST: APIRoute = async ({ request }) => {
  if (!INTEL_ENGINE_URL) {
    return new Response(
      JSON.stringify({ error: "Intel-engine not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const rawMessages = body.messages;
  const safeMessages = (() => {
    if (!Array.isArray(rawMessages)) return [];
    const serialized = JSON.stringify(rawMessages);
    if (serialized.length > 50_000) return [];
    return rawMessages.slice(0, 50);
  })();

  const lastUserMsg = safeMessages.findLast((m: any) => m.role === "user");
  const query: string =
    (typeof lastUserMsg?.content === "string" && lastUserMsg.content) ||
    lastUserMsg?.parts?.find((p: any) => p.type === "text")?.text ||
    "";

  if (!query.trim()) {
    return new Response(JSON.stringify({ error: "No user message found" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  /** Rin answering straight from the model: the fallback while the engine can't answer. */
  const chatFallback = async () =>
    createRinChatStream({
      messages: body.messages as never,
      pathname: typeof body.pathname === "string" ? body.pathname : undefined,
    });

  const fallbackResponse = async (): Promise<Response> => {
    try {
      return (await chatFallback()).toUIMessageStreamResponse();
    } catch {
      return new Response(JSON.stringify({ error: "Intel-engine error" }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      });
    }
  };

  const statedPurpose = cleanStatedPurpose(body.statedPurpose);
  const reaction = cleanReactionContext(body.reaction);

  let engineResponse: Response;
  try {
    engineResponse = await fetch(`${INTEL_ENGINE_URL}/brain/think`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(INTEL_ENGINE_KEY ? { "X-API-Key": INTEL_ENGINE_KEY } : {}),
      },
      body: JSON.stringify({
        query,
        ...(statedPurpose ? { stated_purpose: statedPurpose } : {}),
        ...(reaction
          ? {
              reaction: {
                trajectory_id: reaction.trajectoryId,
                reaction_token: reaction.reactionToken,
                emojis: reaction.emojis,
                answer_excerpt: reaction.answerExcerpt,
              },
            }
          : {}),
        context: cleanContext(body.context),
        reading_settled: cleanReadingSettled(body.readingSettled),
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    return fallbackResponse();
  }

  if (!engineResponse.ok || !engineResponse.body) {
    return fallbackResponse();
  }

  const engineBody = engineResponse.body;

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const textId = crypto.randomUUID();
      let textStarted = false;
      let finished = false;
      let checkDone = false; // a flag, "unchecked" or COMPLETED followed the answer
      let deadline: ReturnType<typeof setTimeout> | undefined;

      const reader = engineBody.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let pendingEventLine = "";

      /** Handles one engine event; returns true when the stream is over. */
      const handle = (event: string, data: string): boolean => {
        if (event === "node_start") {
          // Emit each LangGraph node as a reasoning step so it's visible
          // in the chat as a thinking indicator while the brain processes.
          const rid = crypto.randomUUID();
          writer.write({ type: "reasoning-start", id: rid });
          writer.write({ type: "reasoning-delta", id: rid, delta: data });
          writer.write({ type: "reasoning-end", id: rid });
        } else if (event === "token") {
          // The engine sends each token as a JSON string, so newlines survive.
          let delta: string;
          try {
            delta = JSON.parse(data) as string;
          } catch {
            return false;
          }
          if (typeof delta !== "string") return false;
          if (!textStarted) {
            writer.write({ type: "text-start", id: textId });
            textStarted = true;
          }
          writer.write({ type: "text-delta", id: textId, delta });
        } else if (event === "final_response") {
          if (textStarted) {
            // The tokens already carried the text; ignore the duplicate.
            writer.write({ type: "text-end", id: textId });
          } else {
            let response = "No response received.";
            try {
              const parsed = JSON.parse(data) as { response?: string };
              response = parsed.response ?? response;
            } catch {
              // malformed JSON — use fallback text
            }
            writer.write({ type: "text-start", id: textId });
            writer.write({ type: "text-delta", id: textId, delta: response });
            writer.write({ type: "text-end", id: textId });
          }
          try {
            const part = trajectoryPart(JSON.parse(data));
            if (part)
              writer.write({ ...part, id: crypto.randomUUID() } as never);
          } catch {
            // no usable final data: the answer simply carries no reaction token
          }
          finished = true;
          // Keep reading: flags or "unchecked" may follow the answer.
          deadline = setTimeout(() => {
            reader.cancel().catch(() => {});
          }, AFTER_ANSWER_LIMIT_MS);
          return false;
        } else if (event === "status") {
          if (data.startsWith("ERROR:")) return true;
          if (data.trim() === "COMPLETED" && finished) {
            checkDone = true; // checked, nothing found: silence is correct
            return true;
          }
        } else if (
          event === "reaction_reading" ||
          event === "rin_reaction" ||
          event === "emotion"
        ) {
          const part = toReactionPart(event, data);
          if (part) writer.write({ ...part, id: crypto.randomUUID() } as never);
        } else {
          const part = toKeeperPart(event, data);
          if (part) {
            if (finished) checkDone = true;
            writer.write({ ...part, id: crypto.randomUUID() } as never);
          }
        }
        return false;
      };

      try {
        outer: while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const raw of lines) {
            const line = raw.trimEnd();

            if (line.startsWith("event: ")) {
              pendingEventLine = line;
            } else if (line.startsWith("data: ") && pendingEventLine) {
              const parsed = parseSseLine(pendingEventLine, line);
              pendingEventLine = "";
              if (!parsed) continue;
              if (handle(parsed.event, parsed.data)) break outer;
            }
          }
        }
      } catch {
        // a read failure is handled like any other early end below
      } finally {
        if (deadline) clearTimeout(deadline);
        reader.cancel().catch(() => {});
      }

      if (finished) {
        // The check never reported (cap hit or stream dropped): say so, so silence never reads as verified.
        if (!checkDone) {
          writer.write({
            type: "data-unchecked",
            data: { reason: "timeout" },
            id: crypto.randomUUID(),
          } as never);
        }
        return;
      }

      if (textStarted) {
        // Words are already on screen: keep them and say what happened.
        writer.write({ type: "text-end", id: textId });
        writer.write({
          type: "error",
          errorText: "Rin lost the thread — try again.",
        });
        return;
      }

      // Nothing shown yet: answer through the chat route instead.
      try {
        const rinChat = await chatFallback();
        writer.merge(rinChat.toUIMessageStream({ sendStart: false }));
      } catch {
        writer.write({
          type: "error",
          errorText: "Brain did not return a final response.",
        });
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
};
