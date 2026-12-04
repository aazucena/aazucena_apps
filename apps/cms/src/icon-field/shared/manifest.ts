import manifest from '../icon-manifest.json';
import type { IconManifest } from './types';

// Imported, not read with fs, so `strapi build` emits the JSON into dist/ next to this module.
const iconManifest = manifest as IconManifest;

/** The committed icon list generated from packages/icons. Loaded once and kept in memory. */
export function getManifest(): IconManifest {
  return iconManifest;
}

/** Every name the picker offers; the save check accepts these as new values. */
export const iconNames: ReadonlySet<string> = new Set(
  iconManifest.icons.map((entry) => entry.name)
);
