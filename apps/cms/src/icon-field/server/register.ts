import type { Core } from '@strapi/strapi';

/**
 * Registers the icon custom field. Registered from the app (no plugin), so Strapi gives it the uid
 * `global::icon`. Stored as `text`, the type the old plugin used, so switching attributes keeps the
 * column (a `string` would be varchar(255) and could cut stored SVGs before they are migrated).
 */
export function registerIconField(strapi: Core.Strapi): void {
  if (strapi.get('custom-fields').getAll()['global::icon']) return;
  strapi.customFields.register({ name: 'icon', type: 'text' });
}
