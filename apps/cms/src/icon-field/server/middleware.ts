import type { Core, UID } from '@strapi/strapi';
import { errors } from '@strapi/utils';
import { iconNames } from '../shared/manifest';
import { buildIconPopulate, findIconViolations, type SchemaLookup } from '../shared/validate';

type SaveParams = { data?: unknown; documentId?: string; locale?: string };

/** 'links[2].icon' -> ['links', '2', 'icon'], the path shape the admin maps to a field error. */
const toPathSegments = (path: string): string[] => path.split(/[.[\]]+/).filter(Boolean);

/**
 * Rejects a create or update that writes an icon value outside the manifest, unless the value
 * equals the one already stored in the draft. Every other action (publish, discardDraft, find…)
 * passes straight through, so publishing an unchanged legacy value is never blocked.
 */
export function registerIconMiddleware(strapi: Core.Strapi): void {
  const getSchema: SchemaLookup = (uid) =>
    strapi.getModel(uid as UID.Schema) as ReturnType<SchemaLookup>;

  strapi.documents.use(async (context, next) => {
    if (context.action !== 'create' && context.action !== 'update') return next();

    const populate = buildIconPopulate(context.uid, getSchema);
    if (!populate) return next();

    const { data, documentId, locale } = context.params as SaveParams;
    if (!data || typeof data !== 'object') return next();

    let previous: unknown = null;
    if (context.action === 'update' && documentId) {
      const documents = strapi.documents(context.uid);
      const find = (params: { locale?: string }) =>
        documents.findOne({ documentId, status: 'draft', populate, ...params } as never);
      // A new locale has no draft yet; non-localized values come from the default locale's draft.
      previous = (await find({ locale })) ?? (locale ? await find({}) : null);
    }

    const paths = findIconViolations(data, previous, context.uid, getSchema, iconNames);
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
  });
}
