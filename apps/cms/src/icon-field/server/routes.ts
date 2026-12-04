import type { Core } from '@strapi/strapi';
import { getBrandManifest, getManifest } from '../shared/manifest';

/** Path of the admin route. The admin API has no prefix, so it is served at exactly this path. */
export const ICON_ROUTE_PATH = '/icon-field/icons';
/** The SimpleIcons brand list, a separate response so the picker loads it only when asked. */
export const BRAND_ROUTE_PATH = '/icon-field/icons/brands';

/** Serves the icon manifests to logged-in admins. */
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
      {
        method: 'GET',
        path: BRAND_ROUTE_PATH,
        info: { type: 'admin' },
        handler: (ctx: { body: unknown }) => {
          ctx.body = getBrandManifest();
        },
        config: { policies: ['admin::isAuthenticatedAdmin'] },
      },
    ],
  });
}
