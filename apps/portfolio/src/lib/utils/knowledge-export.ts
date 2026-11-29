import type {
  AboutData,
  BlogPost,
  Experience,
  Project,
  Service,
} from "@aazucena/types";

import { SITE_CONFIG } from "../../config/site";

export type KnowledgeEntry = {
  source_type: "project" | "post" | "service" | "experience" | "about";
  key: string;
  document_id?: string;
  title: string;
  url: string;
  text: string;
  updated_at: string | null;
};

export interface KnowledgeInput {
  projects: Project[];
  posts: BlogPost[];
  services: Service[];
  experiences: Experience[];
  about: AboutData | null;
}

type Block = { type?: unknown; text?: unknown; children?: unknown };

// A list's items each take a line; inline children (text, links) run together.
function blockText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { type, text, children } = node as Block;
  if (typeof text === "string") return text;
  if (!Array.isArray(children)) return "";
  if (type === "list") {
    return children
      .map(blockText)
      .filter((part) => part.length > 0)
      .join("\n");
  }
  return children.map(blockText).join("");
}

// Emphasis markers go; an underscore inside a word (AZUCENA_LYTICS, snake_case) stays.
function markdownText(value: string): string {
  return value
    .replace(/```[^\n]*\n?/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|[^\w])__(.+?)__(?![\w])/g, "$1$2")
    .replace(/\*([^*\s](?:[^*]*?[^*\s])?)\*/g, "$1")
    .replace(/(^|[^\w])_([^_\s](?:[^_]*?[^_\s])?)_(?![\w])/g, "$1$2")
    .replace(/`/g, "")
    .trim();
}

/** Flattens markdown strings and Strapi blocks arrays to plain text. */
export function toPlainText(value: unknown): string {
  if (typeof value === "string") return markdownText(value);
  if (Array.isArray(value)) {
    return value
      .map(blockText)
      .filter((part) => part.length > 0)
      .join("\n\n");
  }
  return "";
}

const join = (...parts: unknown[]): string =>
  parts
    .map((part) => (typeof part === "string" ? part : toPlainText(part)))
    .filter((part) => part.length > 0)
    .join("\n\n");

const iso = (value: unknown): string | null => {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" && value ? value : null;
};

const documentId = (item: object): { document_id?: string } => {
  const id = (item as { documentId?: unknown }).documentId;
  return typeof id === "string" && id ? { document_id: id } : {};
};

export function buildKnowledgeEntries(input: KnowledgeInput): KnowledgeEntry[] {
  const entries: KnowledgeEntry[] = [];

  for (const p of input.projects) {
    if (!p.slug) continue;
    entries.push({
      source_type: "project",
      key: p.slug,
      ...documentId(p),
      title: p.title,
      url: `/projects/${p.slug}`,
      text: join(
        p.title,
        p.shortDescription,
        p.description,
        p.techStack?.map((t) => t.name).join(", "),
      ),
      updated_at: iso(p.updatedAt),
    });
  }

  for (const post of input.posts) {
    if (post.status === "Planned") continue;
    const key = post.slug || String(post.id);
    if (!post.url) continue;
    entries.push({
      source_type: "post",
      key,
      ...documentId(post),
      title: post.title,
      url: post.url,
      text: join(
        post.title,
        post.description,
        post.tags?.map((t) => t.label).join(", "),
      ),
      updated_at: iso(post.updatedAt),
    });
  }

  for (const s of input.services) {
    // The site's transformer already drops disabled services; this guards a raw item.
    if ((s as { enable?: boolean }).enable === false) continue;
    entries.push({
      source_type: "service",
      // documentId survives a re-publish; the row id changes with it.
      key: s.documentId || String(s.id),
      ...documentId(s),
      title: s.title,
      url: "/#services",
      text: join(
        s.title,
        s.shortDescription,
        s.description,
        s.features?.join("\n"),
      ),
      updated_at: null,
    });
  }

  for (const e of input.experiences) {
    if (!e.slug) continue;
    const title = `${e.position} at ${e.company}`;
    entries.push({
      source_type: "experience",
      key: e.slug,
      ...documentId(e),
      title,
      url: `/experiences/${e.slug}`,
      text: join(title, e.description, e.responsibilities),
      updated_at: null,
    });
  }

  if (input.about) {
    const a = input.about;
    const title = `About ${SITE_CONFIG.metadata.siteName}`;
    entries.push({
      source_type: "about",
      key: "about",
      title,
      url: "/about",
      text: join(title, a.tagline, a.descriptions, a.highlights),
      updated_at: null,
    });
  }

  return entries;
}
