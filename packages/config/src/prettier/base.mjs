import { fileURLToPath } from 'node:url';

/**
 * Resolved to an absolute path so every workspace loads the plugin from this package,
 * whether or not the plugin is hoisted to its own node_modules. It must stay the last
 * plugin in any list that extends this one.
 */
const tailwindPlugin = fileURLToPath(import.meta.resolve('prettier-plugin-tailwindcss'));

/**
 * Tailwind v4 needs the CSS entry that holds the theme. The default is the ui globals, which
 * define the Avra utilities (`bg-panel`, `micro-label`). It is absolute because the plugin
 * resolves a relative path from the file's package directory, not from the config file, so
 * one relative value cannot serve every workspace. A workspace with its own entry overrides it.
 */
const uiStylesheet = fileURLToPath(new URL('../../../ui/src/styles/globals.css', import.meta.url));

/** @type {import("prettier").Config} */
export default {
  printWidth: 100,
  semi: true,
  singleQuote: true,
  tabWidth: 2,
  trailingComma: 'all',
  useTabs: false,
  bracketSpacing: true,
  arrowParens: 'always',
  endOfLine: 'lf',
  plugins: [tailwindPlugin],
  tailwindStylesheet: uiStylesheet,
};
