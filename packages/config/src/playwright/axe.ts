import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { FAILING_IMPACTS, WCAG_TAGS, isFailing } from '../a11y';

export interface AxeCheckOptions {
  /** Limit the scan to this selector. */
  include?: string;
  /** Skip these selectors. */
  exclude?: string[];
}

export interface AxeFixture {
  check(opts?: AxeCheckOptions): Promise<void>;
}

/** Scans `page` with the WCAG tags and throws when a violation has a failing impact. */
export function createAxe(page: Page): AxeFixture {
  return {
    async check(opts = {}) {
      let builder = new AxeBuilder({ page }).withTags([...WCAG_TAGS]);
      if (opts.include) builder = builder.include(opts.include);
      for (const selector of opts.exclude ?? []) builder = builder.exclude(selector);
      const { violations } = await builder.analyze();
      const failing = violations.filter((v) => isFailing(v.impact));
      if (failing.length === 0) return;
      const lines = failing.map(
        (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      );
      throw new Error(
        `axe found ${failing.length} violation(s) at ${FAILING_IMPACTS.join('/')} impact:\n${lines.join('\n')}`,
      );
    },
  };
}
