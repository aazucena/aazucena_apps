import { describe, expect, it } from 'vitest';
import { normalizeUrlPath } from '../url-path';

describe('normalizeUrlPath', () => {
  it('drops origin, query, fragment and trailing slash', () => {
    expect(normalizeUrlPath('https://aazucena.com/projects/rps-royale/?ref=x#top')).toBe(
      '/projects/rps-royale',
    );
  });
  it('keeps a bare path', () => {
    expect(normalizeUrlPath('/blog/post')).toBe('/blog/post');
  });
  it('keeps the root as /', () => {
    expect(normalizeUrlPath('https://aazucena.com/')).toBe('/');
    expect(normalizeUrlPath('https://aazucena.com')).toBe('/');
  });
  it('returns an empty string for an empty url', () => {
    expect(normalizeUrlPath('')).toBe('');
  });
});
