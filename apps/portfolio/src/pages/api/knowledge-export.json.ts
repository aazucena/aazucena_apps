import type { APIRoute } from "astro";
import { timingSafeEqual } from "node:crypto";
import {
  DEFAULT_ABOUT,
  DEFAULT_SERVICES,
  getAbout,
  getExperiences,
  getPosts,
  getProjects,
  getServices,
} from "@aazucena/api";
import { buildKnowledgeEntries } from "../../lib/utils/knowledge-export";

export const prerender = false;

const headers = { "Cache-Control": "no-store" };

function keyMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const GET: APIRoute = async ({ request }) => {
  const expected = import.meta.env.INTEL_ENGINE_API_KEY;
  if (!expected) {
    return new Response("knowledge export is not configured", {
      status: 503,
      headers,
    });
  }
  if (!keyMatches(request.headers.get("X-API-Key"), expected)) {
    return new Response("unauthorized", { status: 401, headers });
  }

  const [projects, posts, servicesData, experiences, about] = await Promise.all(
    [
      // fresh: skip the in-process cache, which could still list a just-hidden project.
      getProjects("listed", { fresh: true }),
      getPosts(),
      getServices(),
      getExperiences({ fresh: true }),
      getAbout(),
    ],
  );

  // On a CMS failure getServices and getAbout return their defaults. Leaving
  // those types out makes the engine keep its existing rows for them.
  const entries = buildKnowledgeEntries({
    projects,
    posts,
    services: servicesData === DEFAULT_SERVICES ? [] : servicesData.services,
    experiences,
    about: about === DEFAULT_ABOUT ? null : about,
  });
  return Response.json({ entries }, { headers });
};
