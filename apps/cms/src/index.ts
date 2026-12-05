import type { Core } from '@strapi/strapi';
import { registerIconMiddleware } from './icon-field/server/middleware';
import { registerNavigationIconCheck } from './icon-field/server/navigation';
import { registerIconField } from './icon-field/server/register';
import { registerIconRoutes } from './icon-field/server/routes';

// Plugins register before the app, and rest-cache's register builds every API's route validation,
// which looks up each custom field. So the icon field is registered as soon as Strapi loads this
// file (createStrapi sets global.strapi first); register() below covers a load without it.
const loadingStrapi = (globalThis as { strapi?: Core.Strapi }).strapi;
if (loadingStrapi) registerIconField(loadingStrapi);

export default {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register({ strapi }: { strapi: Core.Strapi }) {
    registerIconField(strapi);
    registerIconRoutes(strapi);
    registerIconMiddleware(strapi);
  },

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  bootstrap({ strapi }: { strapi: Core.Strapi }) {
    registerNavigationIconCheck(strapi);
  },
};
