import type { IconManifest } from './types';

export type ManifestDiff = { added: string[]; removed: string[]; redrawn: string[] };

// Only `svg` and `source` changes count as redrawn; group, style and tag edits are not reported.
export function diffManifests(base: IconManifest, head: IconManifest): ManifestDiff {
  const baseByName = new Map(base.icons.map((icon) => [icon.name, icon]));
  const headByName = new Map(head.icons.map((icon) => [icon.name, icon]));
  const added: string[] = [];
  const removed: string[] = [];
  const redrawn: string[] = [];

  for (const [name, icon] of headByName) {
    const before = baseByName.get(name);
    if (!before) added.push(name);
    else if (before.svg !== icon.svg || before.source !== icon.source) redrawn.push(name);
  }
  for (const name of baseByName.keys()) if (!headByName.has(name)) removed.push(name);

  return { added: added.sort(), removed: removed.sort(), redrawn: redrawn.sort() };
}
