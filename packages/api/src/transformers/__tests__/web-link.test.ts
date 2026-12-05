import { describe, expect, it } from 'vitest';
import { transformWebLink } from '../web-link';

const base = { id: 1, text: 'A', url: 'https://example.com' };

describe('transformWebLink', () => {
  it('transformWebLink keeps a bare name', () => {
    expect(transformWebLink({ ...base, icon: 'Heart' }).icon).toBe('Heart');
  });

  it('transformWebLink reads a legacy name object', () => {
    expect(transformWebLink({ ...base, icon: { name: 'heart', family: 'regular' } }).icon).toBe(
      'heart',
    );
  });

  it('transformWebLink drops a legacy svg string', () => {
    const svg = '<svg viewBox="0 0 1 1"></svg>';
    expect(transformWebLink({ ...base, icon: svg }).icon).toBeNull();
  });

  it('transformWebLink returns null without an icon', () => {
    expect(transformWebLink(base).icon).toBeNull();
  });
});
