import { createReactComponent } from './createReactComponent';

/**
 * Cube Icon (Outline)
 */
export const Cube = createReactComponent('cube', 'Cube', [
  [
    'path',
    {
      d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96L12 12.01l8.73-5.05M12 22.08V12',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * Cube Icon (Solid)
 */
export const CubeSolid = createReactComponent('cube-solid', 'CubeSolid', [
  [
    'path',
    {
      d: 'M11.5 2.14a1 1 0 0 1 1 0l7 4a1 1 0 0 1 .5.86v8a1 1 0 0 1-.5.86l-7 4a1 1 0 0 1-1 0l-7-4a1 1 0 0 1-.5-.86V7a1 1 0 0 1 .5-.86l7-4zM11 19.34l6.13-3.5L11 12.34v7zm2-7l6.13 3.5V8.84L13 12.34zm-1-1.15l6.13-3.5L12 4.19 5.87 7.69 12 11.19zM5 8.84v7l6.13-3.5L5 8.84z',
      fill: 'currentColor',
    },
  ],
]);
