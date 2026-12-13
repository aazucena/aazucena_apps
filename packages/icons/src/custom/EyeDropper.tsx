import { createReactComponent } from './createReactComponent';

/**
 * EyeDropper Icon (Outline)
 */
export const EyeDropper = createReactComponent('eye-dropper', 'EyeDropper', [
  [
    'path',
    {
      d: 'M11 7l6 6M5 19l3-3 11-11a2.83 2.83 0 1 0-4-4L4 12l-3 3v4h4z',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * EyeDropper Icon (Solid)
 */
export const EyeDropperSolid = createReactComponent('eye-dropper-solid', 'EyeDropperSolid', [
  [
    'path',
    {
      d: 'M17.2 2.3a2 2 0 0 0-2.8 0l-11 11L2 15v4a1 1 0 0 0 1 1h4l1.7-1.4 11-11a2 2 0 0 0 0-2.8l-2.5-2.5zM11 7l6 6',
      fill: 'currentColor',
    },
  ],
]);
