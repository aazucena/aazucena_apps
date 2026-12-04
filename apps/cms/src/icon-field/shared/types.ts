// Copy of packages/icons/scripts/manifest/types.ts (the generator's types, the source of truth).
// The CMS installs standalone, so it cannot import from packages/icons; keep the two in step.

export type IconEntry = {
  name: string;
  group: string;
  source: 'mynaui' | 'custom' | 'simple-icons';
  style: 'regular' | 'solid';
  tags: string[];
  svg: string;
};

export type IconManifest = {
  version: { mynaui: string; simpleIcons: string };
  icons: IconEntry[];
};
