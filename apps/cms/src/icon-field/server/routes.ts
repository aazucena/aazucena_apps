import type { Core } from '@strapi/strapi';
import { getManifest } from '../shared/manifest';

/** Path of the admin route. The admin API has no prefix, so it is served at exactly this path. */
export const ICON_ROUTE_PATH = '/icon-field/icons';

/** Serves the icon manifest to logged-in admins: `GET /icon-field/icons`. */
export function registerIconRoutes(strapi: Core.Strapi): void {
  strapi.server.routes({
    type: 'admin',
    routes: [
      {
        method: 'GET',
        path: ICON_ROUTE_PATH,
        info: { type: 'admin' },
        handler: (ctx: { body: unknown }) => {
          ctx.body = getManifest();
        },
        config: { policies: ['admin::isAuthenticatedAdmin'] },
      },
    ],
  });
}
