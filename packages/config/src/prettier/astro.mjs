import { fileURLToPath } from 'node:url';
import base from './base.mjs';

const astroPlugin = fileURLToPath(import.meta.resolve('prettier-plugin-astro'));
const tailwindPlugin = base.plugins[0];

/** @type {import("prettier").Config} */
export default {
  ...base,
  plugins: [astroPlugin, tailwindPlugin],
  overrides: [
    {
      files: '*.astro',
      options: {
        parser: 'astro',
      },
    },
  ],
};
