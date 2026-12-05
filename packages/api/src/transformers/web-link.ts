/**
 * Transformer for shared.web-link component
 * Converts Strapi API response to clean WebLink type
 */

import type { WebLink } from '../validators/web-link';

/**
 * The icon field stores a bare name (or, until migrated, a
 * `{ name, family }` object from the old plugin). Return the name; SVG strings give null.
 */
function readIcon(icon: unknown): string | null {
  // Legacy SVG strings are dropped: RelatedLinks would inject them as HTML.
  if (typeof icon === 'string') return icon.trimStart().startsWith('<') ? null : icon || null;
  const name = (icon as { name?: unknown } | null | undefined)?.name;
  return typeof name === 'string' && name ? name : null;
}

/**
 * Transform a single web link from Strapi format to clean structure
 */
export function transformWebLink(rawLink: any): WebLink {
  return {
    id: rawLink.id,
    text: rawLink.text || '',
    url: rawLink.url || '',
    openInNewTab: rawLink.openInNewTab ?? true,
    icon: readIcon(rawLink.icon),
    description: rawLink.description || null,
  };
}

/**
 * Transform an array of web links
 */
export function transformWebLinks(rawLinks: unknown[] | null | undefined): WebLink[] {
  if (!Array.isArray(rawLinks)) {
    return [];
  }

  return rawLinks.map(transformWebLink);
}
