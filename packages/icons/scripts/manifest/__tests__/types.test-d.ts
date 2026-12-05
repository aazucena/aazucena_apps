import { expectTypeOf, test } from 'vitest';
import type { IconEntry } from '../types';

test('IconEntry source is the three icon sources', () => {
  expectTypeOf<IconEntry['source']>().toEqualTypeOf<'mynaui' | 'custom' | 'simple-icons'>();
});
