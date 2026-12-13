/** axe-core tags that make up the WCAG 2.0 to 2.2 A and AA rule sets. */
export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;

/** Impact levels that fail a test; lower impacts are reported only. */
export const FAILING_IMPACTS = ['serious', 'critical'] as const;

export function isFailing(impact: string | null | undefined): boolean {
  return (FAILING_IMPACTS as readonly string[]).includes(impact ?? '');
}
