import type { APIRoute } from "astro";
import { quickRow } from "../../../lib/utils/chat/reaction-parts";

export const prerender = false;

const TOP_TIMEOUT_MS = 3000;

/** The quick-reaction row: popular emojis from analytics, or the starter set when they can't be read. */
export const GET: APIRoute = async () => {
  const analyticsUrl = import.meta.env.ANALYTICS_URL as string | undefined;
  let top: Array<{ emoji: string }> = [];
  let real = false;
  if (analyticsUrl) {
    try {
      const res = await fetch(`${analyticsUrl}/api/stats/reactions/top`, {
        signal: AbortSignal.timeout(TOP_TIMEOUT_MS),
      });
      if (res.ok) {
        const body = (await res.json()) as { emojis?: unknown };
        if (Array.isArray(body.emojis)) {
          real = true;
          top = body.emojis.filter(
            (e): e is { emoji: string } => typeof e?.emoji === "string",
          );
        }
      }
    } catch {
      // fall back to the starter row
    }
  }
  return new Response(JSON.stringify({ quick: quickRow(top) }), {
    headers: {
      "Content-Type": "application/json",
      // a fallback caches briefly so one failure does not stick at the edge
      "Cache-Control": `public, s-maxage=${real ? 3600 : 60}`,
    },
  });
};
