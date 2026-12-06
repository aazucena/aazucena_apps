import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const root = resolve(fileURLToPath(import.meta.url), '../../../../..');

interface Step {
  run?: { name?: string; command: string };
}
interface WorkflowJob {
  requires?: string[];
}
interface Config {
  jobs: Record<string, { executor?: string; steps: unknown[] }>;
  workflows: Record<
    string,
    {
      when?: unknown;
      jobs: Array<string | Record<string, WorkflowJob>>;
    }
  >;
}

const config = parse(readFileSync(resolve(root, '.circleci/config.yml'), 'utf8')) as Config;

const jobEntry = (workflow: string, job: string): WorkflowJob | undefined => {
  for (const entry of config.workflows[workflow]?.jobs ?? []) {
    if (typeof entry === 'string') {
      if (entry === job) return {};
    } else if (job in entry) {
      return entry[job];
    }
  }
  return undefined;
};

const commands = (job: string): string[] =>
  (config.jobs[job]?.steps as Step[]).filter((step) => step.run).map((step) => step.run!.command);

describe('CircleCI config', () => {
  it('test_unit runs every suite except Storybook, then type-check, then lint', () => {
    const job = config.jobs.test_unit;
    expect(job?.executor).toBe('node-large-executor');
    const run = commands('test_unit').join('\n');
    expect(run).toContain("pnpm turbo test --filter='!@aazucena/storybook'");
    expect(run).toContain('pnpm turbo lint');
    expect(run).toContain("pnpm turbo type-check --filter='!@aazucena/storybook'");
    expect(run.indexOf('pnpm turbo test')).toBeLessThan(run.indexOf('pnpm turbo type-check'));
    expect(run.indexOf('pnpm turbo type-check')).toBeLessThan(run.indexOf('pnpm turbo lint'));
  });

  it('unit_tests runs on every non-main, non-Renovate push', () => {
    const workflow = config.workflows.unit_tests;
    expect(workflow?.when).toEqual({
      and: [
        { not: { equal: ['main', '<< pipeline.git.branch >>'] } },
        { not: '<< pipeline.parameters.run_renovate >>' },
        {
          not: {
            matches: {
              pattern: '^renovate/.*$',
              value: '<< pipeline.git.branch >>',
            },
          },
        },
      ],
    });
    expect(jobEntry('unit_tests', 'setup')).toBeDefined();
    expect(jobEntry('unit_tests', 'test_unit')?.requires).toEqual(['setup']);
  });

  it('main runs test_unit once, in place of test_packages', () => {
    expect(config.jobs.test_packages).toBeUndefined();
    expect(jobEntry('quality_gate', 'test_packages')).toBeUndefined();
    expect(jobEntry('quality_gate', 'test_unit')?.requires).toEqual(['setup']);
    const count = config.workflows.quality_gate!.jobs.filter(
      (entry) => typeof entry !== 'string' && 'test_unit' in entry,
    ).length;
    expect(count).toBe(1);
  });

  it('the Renovate pipeline is unchanged', () => {
    expect(config.workflows.renovate).toEqual({
      when: '<< pipeline.parameters.run_renovate >>',
      jobs: ['renovate'],
    });
    expect(config.workflows.icon_updates).toEqual({
      when: {
        matches: {
          pattern: '^renovate/.*$',
          value: '<< pipeline.git.branch >>',
        },
      },
      jobs: ['setup', { icons_guard: { requires: ['setup'] } }],
    });
  });
});
