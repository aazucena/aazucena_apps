import { describe, expect, it } from 'vitest';
import { getNavigationIcon } from '../src/registry';

describe('getNavigationIcon', () => {
  it('navigation icon resolves kebab and Pascal names', () => {
    expect(getNavigationIcon('briefcase')).not.toBeNull();
    expect(getNavigationIcon('clock-circle')).not.toBeNull();
    expect(getNavigationIcon('Briefcase')).not.toBeNull();
  });

  it('navigation icon returns null for an unknown name', () => {
    expect(getNavigationIcon('definitely-not-an-icon')).toBeNull();
    expect(getNavigationIcon(undefined)).toBeNull();
  });

  it('navigation icon resolves the Code icon, which is also the fallback', () => {
    expect(getNavigationIcon('code')).not.toBeNull();
    expect(getNavigationIcon('Code')).not.toBeNull();
  });

  it('navigation icon returns null for an svg string and an empty string', () => {
    expect(getNavigationIcon('<svg viewBox="0 0 1 1"></svg>')).toBeNull();
    expect(getNavigationIcon('')).toBeNull();
  });
});
