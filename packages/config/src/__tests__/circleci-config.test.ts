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
  commands: Record<string, { steps: Step[] }>;
  jobs: Record<string, { executor?: string; machine?: { image?: string }; steps: unknown[] }>;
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

const SERVICE_JOBS = {
  clickhouse_migrations: [
    'services/clickhouse',
    'apps/analytics/src/app/api/stats/sentinel/route.ts',
    'apps/analytics/src/app/api/stats/trajectories/route.ts',
    'apps/analytics/src/app/api/stats/reactions/top/route.ts',
  ],
  intel_bridge_tests: [
    'services/intel-bridge',
    'apps/analytics/src/lib/service-ids.ts',
    'apps/analytics/src/app/api/health/route.ts',
    'apps/cms/config/cron.ts',
  ],
  intel_engine_tests: ['services/intel-engine'],
} as const;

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

  describe('commit messages', () => {
    it('verify_commits fetches main and lints from the merge base, off main only', () => {
      const run = commands('verify_commits').join('\n');
      expect(run).toContain('git fetch https://github.com/aazucena/aazucena_apps.git main');
      expect(run).toContain('BASE="$(git merge-base FETCH_HEAD HEAD)"');
      // The pinned start is the newest commit with an AI trailer (history is not rewritten).
      expect(run).toContain('PINNED_START=193f063a7bcdb582d814dd162ad9612585c45060');
      expect(run).toContain('git merge-base --is-ancestor "$PINNED_START" HEAD');
      expect(run).toContain('git merge-base --is-ancestor "$BASE" "$PINNED_START"');
      expect(run).toContain('FROM="$PINNED_START"');
      expect(run).toContain('pnpm exec commitlint --from "$FROM" --to HEAD');
      expect(run).toContain('"$CIRCLE_BRANCH" = "main"');
      expect(run).not.toContain('CIRCLE_PR_NUMBER');
    });

    it('verify_commits runs in unit_tests and quality_gate after setup', () => {
      expect(jobEntry('unit_tests', 'verify_commits')?.requires).toEqual(['setup']);
      expect(jobEntry('quality_gate', 'verify_commits')?.requires).toEqual(['setup']);
    });

    it('commitlint is a root dependency and the repo config exists', () => {
      const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
        devDependencies: Record<string, string>;
      };
      expect(pkg.devDependencies['@commitlint/cli']).toBeDefined();
      expect(pkg.devDependencies['@commitlint/config-conventional']).toBeDefined();
      expect(readFileSync(resolve(root, 'commitlint.config.mjs'), 'utf8')).toContain(
        'config-conventional',
      );
    });
  });

  describe('service suites', () => {
    const skipCommand = config.commands.skip_unless_changed?.steps[0]?.run?.command ?? '';

    it('the skip step does nothing on main and halts only on exit 1 elsewhere', () => {
      expect(skipCommand).toContain('if [ "$CIRCLE_BRANCH" = "main" ]; then');
      // main exits before the fetch, so nothing runs there
      expect(skipCommand.indexOf('"$CIRCLE_BRANCH" = "main"')).toBeLessThan(
        skipCommand.indexOf('git fetch'),
      );
      expect(skipCommand).toMatch(/"\$CIRCLE_BRANCH" = "main"\s*\]; then[^]*?exit 0[^]*?fi/);
      expect(skipCommand).toContain('scripts/ci/service-changed.sh FETCH_HEAD');
      expect(skipCommand).toContain('.circleci/config.yml scripts/ci/service-changed.sh');
      expect(skipCommand).toContain('circleci-agent step halt');
      expect(skipCommand).toContain('[ "$status" -eq 1 ]');
      // every fetch names main, so FETCH_HEAD stays main whatever the default branch is
      const fetches = skipCommand.match(/git fetch [^\n|;]*/g) ?? [];
      expect(fetches.length).toBeGreaterThan(0);
      for (const fetch of fetches) expect(fetch.trim()).toMatch(/ main$/);
    });

    it.each(Object.entries(SERVICE_JOBS))(
      '%s skips right after checkout and lists its own paths',
      (job, paths) => {
        const steps = config.jobs[job]!.steps as Array<string | Record<string, { paths?: string }>>;
        expect(steps[0]).toBe('checkout');
        const skip = steps[1] as Record<string, { paths?: string }>;
        const listed = skip.skip_unless_changed?.paths?.split(' ') ?? [];
        expect(listed.length).toBeGreaterThan(0);
        for (const path of paths) expect(listed).toContain(path);
      },
    );

    it('intel_engine_tests lists every document its retrieval fixture expects', () => {
      const fixture = JSON.parse(
        readFileSync(
          resolve(root, 'services/intel-engine/tests/fixtures/retrieval_questions.json'),
          'utf8',
        ),
      ) as { questions: Array<{ id: string; expected: string[] }> };
      const steps = config.jobs.intel_engine_tests!.steps as Array<
        string | Record<string, { paths?: string }>
      >;
      const skip = steps[1] as Record<string, { paths?: string }>;
      const listed = skip.skip_unless_changed?.paths?.split(' ') ?? [];
      const covered = (path: string) =>
        listed.some((entry) => path === entry || path.startsWith(`${entry}/`));
      const expected = fixture.questions.flatMap((question) => question.expected);
      expect(expected.length).toBeGreaterThan(0);
      expect(expected.filter((path) => !covered(path))).toEqual([]);
    });

    it('unit_tests runs the three service jobs without requires', () => {
      for (const job of Object.keys(SERVICE_JOBS)) {
        expect(jobEntry('unit_tests', job)).toBeDefined();
        expect(jobEntry('unit_tests', job)?.requires).toBeUndefined();
      }
    });

    it('quality_gate runs the three service jobs too', () => {
      for (const job of Object.keys(SERVICE_JOBS)) {
        expect(jobEntry('quality_gate', job)).toBeDefined();
      }
    });

    it('service_health_smoke runs on main only, one machine step per service', () => {
      expect(jobEntry('quality_gate', 'service_health_smoke')).toBeDefined();
      expect(jobEntry('unit_tests', 'service_health_smoke')).toBeUndefined();
      const job = config.jobs.service_health_smoke!;
      expect(job.machine?.image).toBe('ubuntu-2404:current');
      expect(job.steps[0]).toBe('checkout');
      const commands = (job.steps.slice(1) as Step[]).map((step) => step.run?.command);
      expect(commands).toEqual([
        'bash scripts/ci/service-health-smoke.sh websocket',
        'bash scripts/ci/service-health-smoke.sh intel-bridge',
        'bash scripts/ci/service-health-smoke.sh intel-engine',
      ]);
    });
  });
  describe('Playwright E2E', () => {
    for (const app of ['portfolio', 'analytics'] as const) {
      it(`test_${app} runs E2E on main only, after build_packages`, () => {
        const job = `test_${app}`;
        expect(jobEntry('quality_gate', job)?.requires).toEqual(['build_packages']);
        expect(jobEntry('unit_tests', job)).toBeUndefined();
        expect(config.jobs[job]!.executor).toBe('node-large-executor');
        const run = commands(job).join('\n');
        expect(run).toContain(`pnpm --filter ${app} exec playwright install chromium`);
        expect(run).toContain(`pnpm turbo e2e --filter=${app}`);
      });

      it(`test_${app} stores its results and report`, () => {
        const steps = config.jobs[`test_${app}`]!.steps as Array<Record<string, { path?: string }>>;
        const stored = (key: string) => steps.map((step) => step[key]?.path).filter(Boolean);
        expect(stored('store_test_results')).toEqual([`apps/${app}/test-results`]);
        expect(stored('store_artifacts')).toEqual([`apps/${app}/playwright-report`]);
      });
    }
  });
});
