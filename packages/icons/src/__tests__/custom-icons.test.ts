import { createElement, type ElementType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as custom from '../custom';

// The barrel also exports plain values (a brand colour); only components render.
const icons = Object.entries(custom).filter(([, value]) => typeof value !== 'string') as [
  string,
  ElementType,
][];

describe('custom icons', () => {
  afterEach(() => vi.restoreAllMocks());

  it('exports icons to check', () => {
    expect(icons.length).toBeGreaterThan(30);
  });

  it.each(icons)('%s renders without a React warning (every node has a key)', (_name, Icon) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const html = renderToStaticMarkup(createElement(Icon, { size: 16 }));
    expect(html).toContain('<svg');
    expect(errors.mock.calls.map((call) => String(call[0]))).toEqual([]);
  });
});
