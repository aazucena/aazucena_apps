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
