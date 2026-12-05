import type { Core } from '@strapi/strapi';
import { errors } from '@strapi/utils';
import { iconNames } from '../shared/manifest';
import { findNavigationIconViolation } from '../shared/navigation';

export const NAVIGATION_ITEM_UID = 'plugin::navigation.navigation-item';

type LifecycleEvent = { params: { data?: unknown } };

function checkNavigationIcon(event: LifecycleEvent): void {
  const data = event.params?.data;
  if (typeof data !== 'object' || data === null || !('additionalFields' in data)) return;
  const bad = findNavigationIconViolation(
    (data as { additionalFields?: unknown }).additionalFields,
    iconNames
  );
  if (bad === undefined) return;
  throw new errors.ValidationError(
    `Unknown icon ${JSON.stringify(bad)} in additionalFields.icon. Use a name from the icon list (e.g. "Briefcase").`,
    {
      errors: [
        {
          path: ['additionalFields', 'icon'],
          message: 'Unknown icon. Use a name from the icon list.',
          name: 'ValidationError',
          value: bad,
        },
      ],
    }
  );
}

/**
 * Refuses a navigation item whose `additionalFields.icon` is not an icon name. The plugin saves
 * items through the document service, so its creates and updates reach these db lifecycles.
 */
export function registerNavigationIconCheck(strapi: Core.Strapi): void {
  strapi.db.lifecycles.subscribe({
    models: [NAVIGATION_ITEM_UID],
    beforeCreate: checkNavigationIcon,
    beforeUpdate: checkNavigationIcon,
  });
}
