import * as React from 'react';
import type { StrapiApp } from '@strapi/strapi/admin';

/** Heart outline shown next to the field in the content-type builder. */
function IconFieldIcon(): React.ReactElement {
  return React.createElement(
    'svg',
    {
      width: 16,
      height: 16,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 2,
      'aria-hidden': true,
    },
    React.createElement('path', {
      d: 'M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10z',
      strokeLinejoin: 'round',
    })
  );
}

/**
 * Registers the admin side of the `global::icon` custom field. The server registers the same name
 * and type (`src/icon-field/server/register.ts`); the stored value is a bare icon name.
 */
export function registerIconField(app: StrapiApp): void {
  app.customFields.register({
    name: 'icon',
    type: 'text',
    intlLabel: { id: 'global.icon-field.label', defaultMessage: 'Icon' },
    intlDescription: {
      id: 'global.icon-field.description',
      defaultMessage: 'Pick an icon the portfolio can draw (mynaui, custom or brand)',
    },
    icon: IconFieldIcon,
    components: {
      // Strapi types `Input` as a prop-less component; it passes the field props at render time.
      Input: async () =>
        (await import('./IconInput')) as unknown as { default: React.ComponentType },
    },
  });
}
