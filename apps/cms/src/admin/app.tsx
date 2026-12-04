import type { StrapiApp } from '@strapi/strapi/admin';
import { registerIconField } from './icon-field/register';
import { strapiTheme } from './theme';

export default {
  config: {
    theme: strapiTheme,
    head: {
      favicon: '/favicon.ico',
    },
  },
  register(app: StrapiApp) {
    registerIconField(app);
  },
  bootstrap() {},
};
