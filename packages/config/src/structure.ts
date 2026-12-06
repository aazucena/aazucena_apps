import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { join, relative, resolve } from 'node:path';
import { IGNORED_DIRS, TEST_ROOTS, walkFiles } from './test-layout';

export type Violation = { path: string; rule: string };

/**
 * Paths the guard skips. Every entry gives its reason.
 */
export const STRUCTURE_ALLOWLIST: ReadonlyArray<{ prefix: string; reason: string }> = [
  {
    prefix: 'packages/ui/src/components/preloader/',
    reason:
      'An app-specific preloader, excluded from the Avra registry and due for its own cleanup.',
  },
  {
    prefix: 'packages/ui/src/components/ui/sonner.tsx',
    reason: "shadcn's own convention: the file exports `Toaster`.",
  },
  {
    prefix: 'packages/ui/src/components/ui/editor.tsx',
    reason: 'Exports `RichEditor`; the name is kept to avoid clashing with other editors.',
  },
  {
    prefix: 'packages/ui/src/components/ui/indicators.tsx',
    reason: 'Exports `Indicator`; a documented naming exception (plural file, singular component).',
  },
  {
    prefix: 'packages/ui/src/components/ui/sidebar-actions.tsx',
    reason: 'split parts of the Sidebar component, named by section; their exports are Sidebar*',
  },
  {
    prefix: 'packages/ui/src/components/ui/sidebar-layout.tsx',
    reason: 'split parts of the Sidebar component, named by section; their exports are Sidebar*',
  },
];

/**
 * Workspaces whose `components.json` is read for the shadcn rules.
 * `apps/portfolio` maps `aliases.ui` to `@/components/ui`, but that folder holds the
 * portfolio's own PascalCase components (flat, no `X/X.tsx`), not shadcn output.
 * It is checked by `app-component-pascal` and `portfolio-ui-flat` instead.
 */
export const SHADCN_EXCLUDED_WORKSPACES = ['apps/portfolio'] as const;

/** Next.js route file names, exempt from `app-component-pascal`. */
const NEXT_ROUTE_FILES = new Set([
  'page',
  'layout',
  'loading',
  'error',
  'not-found',
  'route',
  'template',
  'default',
  'global-error',
]);

/** Kebab-case `.tsx`, with an optional `.impl` suffix (a lazy-loaded code-split file). */
const KEBAB_TSX = /^[a-z0-9]+(-[a-z0-9]+)*(\.impl)?\.tsx$/;
const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
const HOOK_FILE = /^use[A-Z][A-Za-z0-9]*\.tsx?$/;
const TEST_OR_STORY = /\.(test|test-d|stories)\.tsx?$/;
const APP_COMPONENT_ROOTS = ['apps/portfolio/src/components', 'apps/analytics/src/components'];
const PORTFOLIO_COMPONENTS = 'apps/portfolio/src/components';
const PORTFOLIO_UI = `${PORTFOLIO_COMPONENTS}/ui`;
const MAX_PORTFOLIO_DEPTH = 2;

/** True for a file under a `__tests__/` or `__mocks__/` folder (tests, helpers, fixtures). */
const inTestSupport = (rel: string): boolean =>
  rel.split('/').some((part) => part === '__tests__' || part === '__mocks__');

const dirOf = (rel: string): string => rel.slice(0, Math.max(rel.lastIndexOf('/'), 0));
const baseOf = (rel: string): string => rel.slice(rel.lastIndexOf('/') + 1);

/**
 * Reads a workspace tsconfig's `paths` with TypeScript's own parser, so `extends` and
 * comments resolve. `pathsBasePath` is the folder the entries are relative to.
 */
function readPaths(file: string): { paths?: Record<string, string[]>; basePath?: string } {
  const host: ts.ParseConfigFileHost = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(
        `cannot read ${file}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`,
      );
    },
  };
  const parsed = ts.getParsedCommandLineOfConfigFile(file, {}, host);
  if (!parsed) throw new Error(`cannot read ${file}`);
  return { paths: parsed.options.paths, basePath: parsed.options.pathsBasePath as string };
}

/** Reads a JSON file that may carry comments (tsconfig style) with TypeScript's own reader. */
function readJsonc(file: string): any {
  const result = ts.readConfigFile(file, ts.sys.readFile);
  if (result.error) {
    throw new Error(
      `cannot read ${file}: ${ts.flattenDiagnosticMessageText(result.error.messageText, '\n')}`,
    );
  }
  return result.config;
}

/**
 * Resolves a `components.json` `aliases.ui` value to a repo-relative folder through the
 * workspace's tsconfig `paths["@/*"]`. Returns null for an alias that does not start
 * with `@/`; throws when an `@/` alias cannot be resolved.
 */
function resolveUiAlias(root: string, workspace: string, alias: string): string | null {
  if (!alias.startsWith('@/')) return null;
  const tsconfig = `${workspace}/tsconfig.json`;
  const fail = (why: string): never => {
    throw new Error(
      `${workspace}/components.json maps aliases.ui to "${alias}", but ${why} (${tsconfig})`,
    );
  };
  if (!existsSync(join(root, tsconfig))) fail('the workspace has no tsconfig.json');
  const { paths, basePath } = readPaths(join(root, tsconfig));
  const mapped = paths?.['@/*']?.[0];
  if (typeof mapped !== 'string') fail('its tsconfig has no paths["@/*"] entry');
  const target = resolve(
    basePath ?? join(root, workspace),
    (mapped as string).replace(/\/?\*$/, ''),
  );
  const base = relative(join(root, workspace), target).replace(/\\/g, '/');
  return [workspace, base, alias.slice(2)].filter((part) => part !== '').join('/');
}

/** Every file under the scanned roots, as repo-relative POSIX paths. */
function listRepoFiles(root: string): string[] {
  return walkFiles(root, (relPath, isDir) => {
    const top = relPath.split('/')[0] as string;
    if (!(TEST_ROOTS as readonly string[]).includes(top)) return true;
    return isDir && IGNORED_DIRS.has(baseOf(relPath));
  });
}

/** Folders that a `components.json` maps as `aliases.ui`, minus the excluded workspaces. */
export function findShadcnFolders(root: string, files: string[] = listRepoFiles(root)): string[] {
  const folders: string[] = [];
  for (const file of files) {
    if (baseOf(file) !== 'components.json') continue;
    const workspace = dirOf(file);
    if ((SHADCN_EXCLUDED_WORKSPACES as readonly string[]).includes(workspace)) continue;
    const alias = readJsonc(join(root, file))?.aliases?.ui;
    if (typeof alias !== 'string') continue;
    const folder = resolveUiAlias(root, workspace, alias);
    if (folder) folders.push(folder);
  }
  return folders;
}

/** Names a module exports, from declarations and (multi-line) `export { … }` blocks. */
function exportedNames(source: string): string[] {
  const names: string[] = [];
  for (const m of source.matchAll(
    /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class)\s+([A-Za-z_$][\w$]*)/g,
  )) {
    names.push(m[1] as string);
  }
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of (m[1] as string).split(',')) {
      const spec = part.trim().replace(/^type\s+/, '');
      const name = spec
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) names.push(name);
    }
  }
  return names;
}

/** Passes when any export, lowercased, starts with the file stem lowercased without dashes. */
function exportsMatchStem(source: string, stem: string): boolean {
  const wanted = stem.replace(/-/g, '').toLowerCase();
  return exportedNames(source).some((name) => name.toLowerCase().startsWith(wanted));
}

/** Returns every folder and file naming violation under `root`. */
export function findStructureViolations(root: string): Violation[] {
  const files = listRepoFiles(root).filter(
    (file) => !STRUCTURE_ALLOWLIST.some((entry) => file.startsWith(entry.prefix)),
  );

  const violations: Violation[] = [];
  const add = (path: string, rule: string): void => {
    violations.push({ path, rule });
  };
  const shadcn = findShadcnFolders(root, files);
  const inShadcn = (file: string): boolean => shadcn.some((dir) => file.startsWith(`${dir}/`));

  for (const file of files) {
    const name = baseOf(file);
    const isTsx = name.endsWith('.tsx');

    // shadcn-kebab, ui-export-name
    if (isTsx && shadcn.includes(dirOf(file)) && !TEST_OR_STORY.test(name)) {
      if (!KEBAB_TSX.test(name)) {
        add(file, 'shadcn-kebab');
      } else if (!name.startsWith('use-')) {
        const stem = name.replace(/(\.impl)?\.tsx$/, '');
        if (!exportsMatchStem(readFileSync(join(root, file), 'utf8'), stem)) {
          add(file, 'ui-export-name');
        }
      }
    }

    // app-component-pascal
    if (
      isTsx &&
      APP_COMPONENT_ROOTS.some((dir) => file.startsWith(`${dir}/`)) &&
      !inShadcn(file) &&
      !inTestSupport(file) &&
      !TEST_OR_STORY.test(name) &&
      name !== 'index.tsx'
    ) {
      const stem = name.slice(0, -'.tsx'.length);
      if (!NEXT_ROUTE_FILES.has(stem) && !PASCAL.test(stem)) add(file, 'app-component-pascal');
    }

    // portfolio-ui-flat: X/X.tsx
    if (isTsx && dirOf(file).startsWith(`${PORTFOLIO_UI}/`)) {
      const folder = baseOf(dirOf(file));
      if (name === `${folder}.tsx`) add(file, 'portfolio-ui-flat');
    }

    // hook-name
    if (
      file.startsWith('packages/hooks/src/') &&
      /\.tsx?$/.test(name) &&
      !/^index\.tsx?$/.test(name) &&
      !file.split('/').includes('__tests__') &&
      !TEST_OR_STORY.test(name) &&
      !HOOK_FILE.test(name)
    ) {
      add(file, 'hook-name');
    }
  }

  // portfolio-depth: report each too-deep folder once.
  const deep = new Set<string>();
  for (const file of files) {
    if (!file.startsWith(`${PORTFOLIO_COMPONENTS}/`) || inTestSupport(file)) continue;
    const segments = dirOf(file)
      .slice(PORTFOLIO_COMPONENTS.length + 1)
      .split('/');
    if (segments[0] === '') continue;
    if (segments.length > MAX_PORTFOLIO_DEPTH) {
      deep.add(`${PORTFOLIO_COMPONENTS}/${segments.slice(0, MAX_PORTFOLIO_DEPTH + 1).join('/')}`);
    }
  }
  for (const dir of [...deep].sort()) add(dir, 'portfolio-depth');

  return violations.sort((a, b) => a.path.localeCompare(b.path) || a.rule.localeCompare(b.rule));
}
