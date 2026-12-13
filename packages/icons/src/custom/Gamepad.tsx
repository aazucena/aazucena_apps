import { createReactComponent } from './createReactComponent';

/**
 * Gamepad Icon (Outline)
 */
export const Gamepad = createReactComponent('gamepad', 'Gamepad', [
  [
    'path',
    {
      d: 'M6 12h4m-2-2v4m7-2h.01M18 10h.01M15 12h.01M18 14h.01M6 15a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3c-1 0-2 1-2 2v1a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-1c0-1-1-2-2-2z',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * Gamepad Icon (Solid)
 */
export const GamepadSolid = createReactComponent('gamepad-solid', 'GamepadSolid', [
  [
    'path',
    {
      d: 'M6 5a4 4 0 0 0-4 4v3a4 4 0 0 0 4 4c.6 0 1 .4 1 1v1a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3v-1c0-.6.4-1 1-1a4 4 0 0 0 4-4V9a4 4 0 0 0-4-4H6zm2 4a1 1 0 0 1 1 1v1h1a1 1 0 1 1 0 2H9v1a1 1 0 1 1-2 0v-1H6a1 1 0 1 1 0-2h1v-1a1 1 0 0 1 1-1zm7 1a1 1 0 1 1 2 0 1 1 0 0 1-2 0zm3 0a1 1 0 1 1 2 0 1 1 0 0 1-2 0zm-1.5 2a1 1 0 1 1 2 0 1 1 0 0 1-2 0zm0 2a1 1 0 1 1 2 0 1 1 0 0 1-2 0z',
      fill: 'currentColor',
    },
  ],
]);
