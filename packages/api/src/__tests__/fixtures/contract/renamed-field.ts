import type { StrapiAttribute } from '../../helpers/strapi-schema';

/** A CMS schema where `author` was renamed to `authorName`; the validator still requires `author`. */
export const renamedFieldAttributes: Record<string, StrapiAttribute> = {
  authorName: { type: 'string' },
  content: { type: 'text' },
  rating: { type: 'integer' },
};
