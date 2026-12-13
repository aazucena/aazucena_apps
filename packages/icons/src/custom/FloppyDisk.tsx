import { createReactComponent } from './createReactComponent';

/**
 * FloppyDisk Icon (Outline)
 */
export const FloppyDisk = createReactComponent('floppy-disk', 'FloppyDisk', [
  [
    'path',
    {
      d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM7 3v5h8V3M7 21v-8h10v8',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: '2',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
]);

/**
 * FloppyDisk Icon (Solid)
 */
export const FloppyDiskSolid = createReactComponent('floppy-disk-solid', 'FloppyDiskSolid', [
  [
    'path',
    {
      d: 'M5 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8l-5-5H5zm10 5H7V5h8v3zm2 11H7v-6h10v6z',
      fill: 'currentColor',
    },
  ],
]);
