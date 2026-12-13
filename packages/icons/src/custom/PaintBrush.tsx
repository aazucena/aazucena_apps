import { createReactComponent } from './createReactComponent';

/**
 * PaintBrush Icon (Outline)
 */
export const PaintBrush = createReactComponent('paint-brush', 'PaintBrush', [
  [
    'path',
    {
      d: 'M18.37 3.63a3.89 3.89 0 0 0-5.5 0l-8.24 8.24a3.89 3.89 0 0 0 0 5.5l.63.63a3.89 3.89 0 0 0 5.5 0l8.24-8.24a3.89 3.89 0 0 0 0-5.5l-.63-.63zM14.5 7.5l2 2',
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
      d: 'M9 14l-4 4v3h3l4-4',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * PaintBrush Icon (Solid)
 */
export const PaintBrushSolid = createReactComponent('paint-brush-solid', 'PaintBrushSolid', [
  [
    'path',
    {
      d: 'M18.37 2.22a5.3 5.3 0 0 0-7.5 0l-1.4 1.4 7.5 7.5 1.4-1.4a5.3 5.3 0 0 0 0-7.5zm-9.6 2.1L3.63 9.46a5.3 5.3 0 0 0 0 7.5l.63.63a5.3 5.3 0 0 0 7.5 0l5.14-5.14-8.13-8.13zM3 18v3a1 1 0 0 0 1 1h3l10-10-4-4L3 18z',
      fill: 'currentColor',
    },
  ],
]);
