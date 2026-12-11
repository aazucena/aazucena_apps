import type { APIRoute } from "astro";
import {
  proxyReaction,
  reactionSchema,
} from "../../lib/utils/chat/reaction-proxy";

export const prerender = false;

/** Adds or removes one emoji reaction on a Rin answer. */
export const POST: APIRoute = ({ request }) =>
  proxyReaction(request, "/brain/reaction", reactionSchema, (v) => ({
    trajectory_id: v.trajectoryId,
    reaction_token: v.reactionToken,
    visitor_id: v.visitorId,
    emoji: v.emoji,
    action: v.action,
  }));
