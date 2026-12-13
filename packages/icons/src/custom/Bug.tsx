import { createReactComponent } from './createReactComponent';

/**
 * Bug Icon (Outline)
 */
export const Bug = createReactComponent('bug', 'Bug', [
  [
    'path',
    {
      d: 'M12 6V3m0 0l-3 2m3-2l3 2M8 8.4V7a4 4 0 0 1 8 0v1.4M12 21V9m0 0a6 6 0 0 0-6 6v3a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3a6 6 0 0 0-6-6zM6 13H3m0 3h3M18 13h3m-3 3h3',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * Bug Icon (Solid)
 */
export const BugSolid = createReactComponent('bug-solid', 'BugSolid', [
  [
    'path',
    {
      d: 'M13 2.1a1 1 0 0 0-2 0l-3 2a1 1 0 0 0 1.1 1.7L11 4.5V6h-.2a5 5 0 0 0-4.8 4H3a1 1 0 0 0 0 2h2.1a7 7 0 0 0 0 2H3a1 1 0 0 0 0 2h3a5 5 0 0 0 4.8 4h.2v1a1 1 0 0 0 2 0v-1h.2a5 5 0 0 0 4.8-4H21a1 1 0 0 0 0-2h-2.1a7 7 0 0 0 0-2H21a1 1 0 0 0 0-2h-3a5 5 0 0 0-4.8-4H13V4.5l1.9 1.3a1 1 0 0 0 1.1-1.7l-3-2zM11 8v13H7a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3h4zm2 0h4a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3h-4V8z',
      fill: 'currentColor',
    },
  ],
]);
