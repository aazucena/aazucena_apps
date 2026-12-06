import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { listTestFiles } from './test-layout';

function parseConfig(configPath: string): ts.ParsedCommandLine {
  const absolute = resolve(configPath);
  const host: ts.ParseConfigFileHost = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  };
  const parsed = ts.getParsedCommandLineOfConfigFile(absolute, {}, host);
  if (!parsed) throw new Error(`cannot parse ${absolute}`);
  return parsed;
}

const normalize = (path: string): string => resolve(path).replace(/\\/g, '/');

/**
 * Test files under `workspaceDir` that no given tsconfig puts in its program.
 * `workspaceDir` must sit inside the repo; configs are paths to tsconfig files.
 * `testFiles` (repo-relative, as `listTestFiles` returns) saves a walk when the caller has the list.
 */
export function untypedTestFiles(
  workspaceDir: string,
  configs: string[],
  testFiles?: string[],
): string[] {
  const covered = new Set<string>();
  for (const config of configs) {
    for (const file of parseConfig(config).fileNames) covered.add(normalize(file));
  }
  const root = resolve(workspaceDir);
  const repoRoot = findRepoRoot(root);
  const prefix = normalize(root) + '/';
  return (testFiles ?? listTestFiles(repoRoot))
    .map((rel) => normalize(resolve(repoRoot, rel)))
    .filter((abs) => abs.startsWith(prefix) && !covered.has(abs))
    .map((abs) => abs.slice(normalize(repoRoot).length + 1));
}

function findRepoRoot(from: string): string {
  let dir = from;
  while (!ts.sys.fileExists(resolve(dir, 'pnpm-workspace.yaml'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`no pnpm-workspace.yaml above ${from}`);
    dir = parent;
  }
  return dir;
}

const STRICT_FAMILY = [
  'strictNullChecks',
  'noImplicitAny',
  'strictFunctionTypes',
  'strictBindCallApply',
  'strictPropertyInitialization',
  'noImplicitThis',
  'alwaysStrict',
  'useUnknownInCatchVariables',
] as const;

/**
 * True when the config resolves to `strict: true`, directly or through `extends`,
 * and no option in the strict family is switched back off.
 */
export function isStrict(configPath: string): boolean {
  const options = parseConfig(configPath).options as Record<string, unknown>;
  return options.strict === true && STRICT_FAMILY.every((flag) => options[flag] !== false);
}
