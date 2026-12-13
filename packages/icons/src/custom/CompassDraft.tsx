import { createReactComponent } from './createReactComponent';

/**
 * CompassDraft Icon (Outline)
 */
export const CompassDraft = createReactComponent('compass-draft', 'CompassDraft', [
  [
    'path',
    {
      d: 'M12 2v2m0 16v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
  [
    'path',
    {
      d: 'M12 12l4 4',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * CompassDraft Icon (Solid)
 */
export const CompassDraftSolid = createReactComponent('compass-draft-solid', 'CompassDraftSolid', [
  [
    'path',
    {
      d: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 14a4 4 0 1 1 4-4 4 4 0 0 1-4 4zm1-4h3l-4 4v-3h-3l4-4v3z',
      fill: 'currentColor',
    },
  ],
]);
