import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODEL_PRICES } from '@aazucena/constants';
import {
  MODEL_REGISTRY,
  SAVINGS_BASELINE_MODEL,
  calculateAiCost,
  calculateHypotheticalCost,
} from '../pricing';

describe('AI pricing adapter', () => {
  it('prices unknown models at zero through the default entry', () => {
    expect(MODEL_REGISTRY.default).toEqual({ in: 0, out: 0 });
  });

  it('keeps every catalogue price', () => {
    for (const [id, price] of Object.entries(MODEL_PRICES)) {
      expect(MODEL_REGISTRY[id]).toEqual(price);
    }
  });

  it('prices the hypothetical call on the savings baseline', () => {
    const cost = calculateHypotheticalCost(1_000_000, 1_000_000);
    expect(cost).toBe(calculateAiCost(SAVINGS_BASELINE_MODEL, 1_000_000, 1_000_000));
    expect(cost).toBeGreaterThan(0);
  });

  it('stays identical to the analytics copy', () => {
    const here = readFileSync(resolve(__dirname, '../pricing.ts'), 'utf8');
    const analytics = readFileSync(
      resolve(__dirname, '../../../../../../apps/analytics/src/lib/services/ai/pricing.ts'),
      'utf8',
    );
    expect(analytics).toBe(here);
  });
});
