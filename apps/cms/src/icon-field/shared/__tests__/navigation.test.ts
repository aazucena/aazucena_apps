import { describe, expect, it } from 'vitest';
import { iconNames } from '../manifest';
import { findNavigationIconViolation, isAcceptedNavigationIcon } from '../navigation';

describe('navigation icon', () => {
  it('navigation icon accepts a manifest name', () => {
    expect(isAcceptedNavigationIcon('Briefcase', iconNames)).toBe(true);
    expect(isAcceptedNavigationIcon('SiGithub', iconNames)).toBe(true);
  });

  it('navigation icon accepts a legacy kebab name', () => {
    // Production still holds the navigation plugin's kebab names until the migration runs, and the
    // plugin re-saves the whole tree, so these have to keep saving.
    expect(isAcceptedNavigationIcon('briefcase', iconNames)).toBe(true);
    expect(isAcceptedNavigationIcon('clock-circle', iconNames)).toBe(true);
  });

  it('navigation icon accepts an empty value', () => {
    for (const value of [undefined, null, '', '  ']) {
      expect(isAcceptedNavigationIcon(value, iconNames)).toBe(true);
    }
  });

  it('navigation icon refuses an unknown name', () => {
    expect(isAcceptedNavigationIcon('Brifcase', iconNames)).toBe(false);
    expect(isAcceptedNavigationIcon('brif-case', iconNames)).toBe(false);
    expect(isAcceptedNavigationIcon('<svg><path d="M1 1"/></svg>', iconNames)).toBe(false);
    expect(isAcceptedNavigationIcon(42, iconNames)).toBe(false);
  });
});

describe('findNavigationIconViolation', () => {
  it('returns the refused icon from additionalFields, as an object or a JSON string', () => {
    expect(findNavigationIconViolation({ icon: 'Brifcase', label: 'x' }, iconNames)).toBe(
      'Brifcase'
    );
    expect(findNavigationIconViolation('{"icon":"Brifcase"}', iconNames)).toBe('Brifcase');
  });

  it('returns undefined when there is no icon or it is accepted', () => {
    for (const fields of [undefined, null, {}, { label: 'x' }, { icon: 'briefcase' }, '{}', 'x']) {
      expect(findNavigationIconViolation(fields, iconNames)).toBeUndefined();
    }
  });
});
