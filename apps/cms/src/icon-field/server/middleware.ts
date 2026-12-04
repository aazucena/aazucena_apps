import type { Core, UID } from '@strapi/strapi';
import { errors } from '@strapi/utils';
import { iconNames } from '../shared/manifest';
import { buildIconPopulate, findIconViolations, type SchemaLookup } from '../shared/validate';

type SaveParams = { data?: unknown; documentId?: string; locale?: string };
type DocumentContext = { uid: string; action: string; params: unknown };

/** Loads the draft of a document with the given populate, or null when there is none. */
export type FindDraft = (
  uid: string,
  documentId: string,
  locale: string | undefined,
  populate: Record<string, unknown>
) => Promise<unknown>;

export type IconMiddlewareDeps = {
  getSchema: SchemaLookup;
  findDraft: FindDraft;
  names: ReadonlySet<string>;
};

/**
 * The actions that write `data`, and where each finds the value already stored. `update` compares
 * with the document's own draft, `clone` with the source document's draft, `create` with nothing.
 * Every other action (publish, unpublish, discardDraft, reads, delete) is never checked, so
 * publishing an unchanged legacy value is never blocked.
 */
const WRITE_ACTIONS: ReadonlyMap<string, 'none' | 'document'> = new Map([
  ['create', 'none'],
  ['update', 'document'],
  ['clone', 'document'],
]);

/** 'links[2].icon' -> ['links', '2', 'icon'], the path shape the admin maps to a field error. */
const toPathSegments = (path: string): string[] => path.split(/[.[\]]+/).filter(Boolean);

/**
 * Rejects a write that stores an icon value outside the manifest, unless the value equals the one
 * already stored (in the document's draft, or the source's draft for a clone).
 */
export function createIconMiddleware({ getSchema, findDraft, names }: IconMiddlewareDeps) {
  return async (context: DocumentContext, next: () => unknown): Promise<unknown> => {
    const previousFrom = WRITE_ACTIONS.get(context.action);
    if (!previousFrom) return next();

    const populate = buildIconPopulate(context.uid, getSchema);
    if (!populate) return next();

    const { data, documentId, locale } = (context.params ?? {}) as SaveParams;
    if (!data || typeof data !== 'object') return next();

    let previous: unknown = null;
    if (previousFrom === 'document' && documentId) {
      // A new locale has no draft yet; non-localized values come from the default locale's draft.
      previous =
        (await findDraft(context.uid, documentId, locale, populate)) ??
        (locale ? await findDraft(context.uid, documentId, undefined, populate) : null);
    }

    const paths = findIconViolations(data, previous, context.uid, getSchema, names);
    if (paths.length > 0) {
      throw new errors.ValidationError(
        `Unknown icon at ${paths.join(', ')}. Pick an icon from the list.`,
        {
          errors: paths.map((path) => ({
            path: toPathSegments(path),
            message: 'Unknown icon. Pick an icon from the list.',
            name: 'ValidationError',
            value: null,
          })),
        }
      );
    }

    return next();
  };
}

export function registerIconMiddleware(strapi: Core.Strapi): void {
  const middleware = createIconMiddleware({
    getSchema: (uid) => strapi.getModel(uid as UID.Schema) as ReturnType<SchemaLookup>,
    findDraft: (uid, documentId, locale, populate) =>
      strapi
        .documents(uid as UID.ContentType)
        .findOne({ documentId, status: 'draft', populate, ...(locale ? { locale } : {}) } as never),
    names: iconNames,
  });
  // Strapi's Middleware type ties `next`'s result to each action; this one only forwards it.
  strapi.documents.use(middleware as Parameters<typeof strapi.documents.use>[0]);
}
