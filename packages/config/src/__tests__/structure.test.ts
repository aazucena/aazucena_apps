import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { findShadcnFolders, findStructureViolations } from '../structure';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const roots: string[] = [];

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [entry.name],
  );
}

/** Builds a temp repo. Keys are paths, values are file contents. */
function makeTree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'structure-'));
  roots.push(root);
  for (const [file, content] of Object.entries(files)) {
    const full = join(root, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

const uiJson = JSON.stringify({ aliases: { ui: '@/components/ui' } });
const uiTree = {
  'packages/ui/components.json': uiJson,
  'packages/ui/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
};

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('findStructureViolations', () => {
  it('flags a PascalCase file in a shadcn ui folder', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/Button.tsx': 'export function Button() {}',
    });
    expect(findStructureViolations(root)).toEqual([
      { path: 'packages/ui/src/components/ui/Button.tsx', rule: 'shadcn-kebab' },
    ]);
  });

  it('flags an export name that does not match the file', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/date-picker.tsx': 'export function Calendar() {}',
      'packages/ui/src/components/ui/datepicker.tsx': 'export { Datepicker }',
      'packages/ui/src/components/ui/card.tsx':
        'export const CardHeader = 1\nexport const Card = 2',
    });
    expect(findStructureViolations(root)).toEqual([
      { path: 'packages/ui/src/components/ui/date-picker.tsx', rule: 'ui-export-name' },
    ]);
  });

  it('accepts an acronym export (cta.tsx -> CTA)', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/cta.tsx': 'export { CTA, ctaVariants };',
      'packages/ui/src/components/ui/input-otp.tsx': 'export { InputOTP };',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('accepts a prefixed sub-component export (dashboard.tsx -> DashboardCard)', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/dashboard.tsx': 'export const DashboardCard = 1',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('reads names from a multi-line export block', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/metadata.tsx':
        'export {\n  helper,\n  MetaData,\n  type X,\n};',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('still flags a true mismatch', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/toast.tsx': 'export { Sonner }',
    });
    expect(findStructureViolations(root)).toEqual([
      { path: 'packages/ui/src/components/ui/toast.tsx', rule: 'ui-export-name' },
    ]);
  });

  it('accepts a .impl split file', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/ui/map.impl.tsx': 'export function Map() {}',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('skips the portfolio components.json', () => {
    const root = makeTree({
      'apps/portfolio/components.json': uiJson,
      'apps/portfolio/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      'apps/portfolio/src/components/ui/Button.tsx': 'export default function Button() {}',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('flags a lowercase app component and allows Next route files', () => {
    const root = makeTree({
      'apps/analytics/src/components/chart-card.tsx': '',
      'apps/analytics/src/components/ChartCard.tsx': '',
      'apps/analytics/src/components/index.tsx': '',
      'apps/analytics/src/components/page.tsx': '',
      'apps/analytics/src/components/ChartCard.test.tsx': '',
    });
    expect(findStructureViolations(root)).toEqual([
      { path: 'apps/analytics/src/components/chart-card.tsx', rule: 'app-component-pascal' },
    ]);
  });

  it('flags an X/X.tsx folder in portfolio ui', () => {
    const root = makeTree({ 'apps/portfolio/src/components/ui/Card/Card.tsx': '' });
    expect(findStructureViolations(root)).toContainEqual({
      path: 'apps/portfolio/src/components/ui/Card/Card.tsx',
      rule: 'portfolio-ui-flat',
    });
  });

  it('flags nesting deeper than two levels', () => {
    const root = makeTree({
      'apps/portfolio/src/components/a/b/Ok.tsx': '',
      'apps/portfolio/src/components/a/b/c/TooDeep.tsx': '',
    });
    expect(findStructureViolations(root)).toEqual([
      { path: 'apps/portfolio/src/components/a/b/c', rule: 'portfolio-depth' },
    ]);
  });

  it('ignores files under __tests__ for component naming and depth', () => {
    const root = makeTree({
      'apps/portfolio/src/components/ui/journey/JourneyMap.tsx': '',
      'apps/portfolio/src/components/ui/journey/__tests__/JourneyMap.test.tsx': '',
      'apps/analytics/src/components/charts/__tests__/helpers/renderChart.tsx': '',
      'apps/analytics/src/components/charts/__tests__/fixtures/sample-data.tsx': '',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('flags a hook file without the use prefix', () => {
    const root = makeTree({
      'packages/hooks/src/dom/useModal.ts': '',
      'packages/hooks/src/dom/index.ts': '',
      'packages/hooks/src/dom/__tests__/helper.ts': '',
      'packages/hooks/src/dom/modal.ts': '',
      'packages/hooks/src/dom/usemodal.ts': '',
    });
    expect(findStructureViolations(root)).toEqual([
      { path: 'packages/hooks/src/dom/modal.ts', rule: 'hook-name' },
      { path: 'packages/hooks/src/dom/usemodal.ts', rule: 'hook-name' },
    ]);
  });

  it('honours the allowlist', () => {
    const root = makeTree({
      ...uiTree,
      'packages/ui/src/components/preloader/Loader.tsx': 'export function Other() {}',
    });
    expect(findStructureViolations(root)).toEqual([]);
  });

  it('resolves the ui alias through a commented tsconfig that maps @/* to ./*', () => {
    const root = makeTree({
      'apps/web/components.json': uiJson,
      'apps/web/tsconfig.json':
        '{\n // comment\n "compilerOptions": { /* block */ "paths": { "@/*": ["./*"] } } }',
    });
    expect(findShadcnFolders(root)).toEqual(['apps/web/components/ui']);
  });

  it('reads tsconfig paths through extends', () => {
    const root = makeTree({
      'apps/web/components.json': uiJson,
      'apps/web/tsconfig.base.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
      'apps/web/tsconfig.json': '{ "extends": "./tsconfig.base.json" }',
    });
    expect(findShadcnFolders(root)).toEqual(['apps/web/src/components/ui']);
  });

  it('throws when an @/ ui alias cannot be resolved', () => {
    const noPaths = makeTree({
      'apps/web/components.json': uiJson,
      'apps/web/tsconfig.json': '{}',
    });
    expect(() => findShadcnFolders(noPaths)).toThrow(/apps\/web/);
    const noConfig = makeTree({ 'apps/web/components.json': uiJson });
    expect(() => findShadcnFolders(noConfig)).toThrow(/apps\/web/);
    const broken = makeTree({
      'apps/web/components.json': uiJson,
      'apps/web/tsconfig.json': '{ "compilerOptions": ',
    });
    expect(() => findShadcnFolders(broken)).toThrow(/apps\/web/);
  });

  it('skips a non-@/ ui alias', () => {
    const root = makeTree({
      'apps/sb/components.json': JSON.stringify({ aliases: { ui: '@aazucena/ui' } }),
    });
    expect(findShadcnFolders(root)).toEqual([]);
  });

  it('finds exactly the two shadcn folders in the repo', () => {
    expect(findShadcnFolders(repoRoot).sort()).toEqual([
      'apps/analytics/src/components/ui',
      'packages/ui/src/components/ui',
    ]);
  });

  it('every hard-coded root exists and holds files', () => {
    for (const dir of [
      'apps/portfolio/src/components',
      'apps/analytics/src/components',
      'packages/hooks/src',
    ]) {
      expect(listFiles(join(repoRoot, dir)).length, dir).toBeGreaterThan(0);
    }
  });

  it('the repo follows the structure rules', () => {
    expect(findStructureViolations(repoRoot)).toEqual([]);
  });
});
