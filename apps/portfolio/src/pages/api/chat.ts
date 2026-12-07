import type { APIRoute } from "astro";
import { createRinChatStream } from "../../lib/utils/chat/rin-chat-stream";
import { sanitizeMessages } from "~/lib/utils/chat/sanitize-messages";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== "object" || parsed === null) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const sanitized = sanitizeMessages(body.messages);
  if (!sanitized.ok) {
    return new Response(JSON.stringify({ error: sanitized.error }), {
      status: sanitized.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  const result = await createRinChatStream({
    messages: body.messages as never,
    pathname: typeof body.pathname === "string" ? body.pathname : undefined,
  });
  return result.toUIMessageStreamResponse();
};
