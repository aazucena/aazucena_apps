import { createReactComponent } from './createReactComponent';

/**
 * Palette Icon (Outline)
 */
export const Palette = createReactComponent('palette', 'Palette', [
  [
    'path',
    {
      d: 'M12 21a9 9 0 1 1 0-18c2.3 0 4.6.9 6.2 2.5 1.6 1.6 2.5 3.9 2.5 6.2 0 1-.4 2-1.1 2.7-.7.7-1.7 1.1-2.7 1.1h-1.1c-.5 0-1 .4-1 1 0 .3.1.6.3.8.3.3.5.7.5 1.1 0 .5-.2 1-.6 1.4-.4.4-.9.6-1.4.6H12zM7.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM11.5 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * Palette Icon (Solid)
 */
export const PaletteSolid = createReactComponent('palette-solid', 'PaletteSolid', [
  [
    'path',
    {
      d: 'M12 2a10 10 0 1 0 10 10c0-1.4-.5-2.7-1.5-3.7C19.5 7.3 18.2 6.8 16.8 6.8h-.6c-.1 0-.2.1-.2.2 0 .1.1.2.2.3.4.4.6 1 .6 1.6 0 1.2-.5 2.3-1.4 3.1-.9.9-2 1.4-3.2 1.4h-1.4c-.6 0-1 .4-1 1 0 .3.1.6.3.8.3.3.5.7.5 1.1 0 1.1-.9 2-2 2h-1.4c-1.1 0-2-.9-2-2v-.6c0-1.1.9-2 2-2h.6c.1 0 .2-.1.2-.2 0-.1-.1-.2-.2-.3C6.5 9.3 6 8 6 6.6 6 3.5 8.5 1 11.6 1H12zM7.5 9a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11.5 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM16.5 9a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
      fill: 'currentColor',
    },
  ],
]);
