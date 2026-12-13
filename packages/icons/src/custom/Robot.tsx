import { createReactComponent } from './createReactComponent';

/**
 * Robot Icon (Outline)
 */
export const Robot = createReactComponent('robot', 'Robot', [
  [
    'path',
    {
      d: 'M12 8V4m0 0H9m3 0h3M7 8h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM9 12v.01M15 12v.01M8 16h8',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * Robot Icon (Solid)
 */
export const RobotSolid = createReactComponent('robot-solid', 'RobotSolid', [
  [
    'path',
    {
      d: 'M12 2a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v1h1a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3h1V5a1 1 0 0 1 1-1h2V3a1 1 0 0 1 1-1zm-3 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8 15a1 1 0 0 0 0 2h8a1 1 0 1 0 0-2H8z',
      fill: 'currentColor',
    },
  ],
]);
