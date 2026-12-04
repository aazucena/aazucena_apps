import type { Core } from '@strapi/strapi';
import { registerIconMiddleware } from './icon-field/server/middleware';
import { registerIconField } from './icon-field/server/register';
import { registerIconRoutes } from './icon-field/server/routes';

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
  bootstrap(/* { strapi }: { strapi: Core.Strapi } */) {},
};
