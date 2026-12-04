import manifest from '../icon-manifest.json';
import brandManifest from '../brand-manifest.json';
import type { IconManifest } from './types';

// Imported, not read with fs, so `strapi build` emits the JSON into dist/ next to this module.
const iconManifest = manifest as IconManifest;
const brands = brandManifest as IconManifest;

/** The committed icon list generated from packages/icons. Loaded once and kept in memory. */
export function getManifest(): IconManifest {
  return iconManifest;
}

/** The committed SimpleIcons brand list (a separate file; the picker loads it on demand). */
export function getBrandManifest(): IconManifest {
  return brands;
}

/** Every name the picker offers from either list; the save check accepts these as new values. */
export const iconNames: ReadonlySet<string> = new Set([
  ...iconManifest.icons.map((entry) => entry.name),
  ...brands.icons.map((entry) => entry.name),
]);
