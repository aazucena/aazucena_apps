import type { APIRoute } from "astro";
import {
  confirmSchema,
  proxyReaction,
} from "../../../lib/utils/chat/reaction-proxy";

export const prerender = false;

/** Records the meaning the visitor picked for their reaction. */
export const POST: APIRoute = ({ request }) =>
  proxyReaction(request, "/brain/reaction/confirm", confirmSchema, (v) => ({
    trajectory_id: v.trajectoryId,
    reaction_token: v.reactionToken,
    visitor_id: v.visitorId,
    meaning: v.meaning,
    tone: v.tone,
  }));
