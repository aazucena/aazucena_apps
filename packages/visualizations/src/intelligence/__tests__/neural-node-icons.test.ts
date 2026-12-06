import { describe, expect, it } from 'vitest';
import { DEFAULT_NEURAL_ICON_MAP } from '../NeuralNode';

describe('neural node icon map', () => {
  it('has no mapping for the removed auditor and fiscal experts', () => {
    expect(DEFAULT_NEURAL_ICON_MAP).not.toHaveProperty('auditor');
    expect(DEFAULT_NEURAL_ICON_MAP).not.toHaveProperty('fiscal');
  });

  it('keeps a mapping for each expert intel-engine still runs', () => {
    for (const key of ['sage', 'architect', 'navigator', 'chronicler', 'librarian']) {
      expect(DEFAULT_NEURAL_ICON_MAP).toHaveProperty(key);
    }
  });
});
