import baseConfig from '@aazucena/config/prettier/base.mjs';

/** @type {import("prettier").Config} */
export default {
  ...baseConfig,
  tailwindStylesheet: './styles/globals.css',
};
