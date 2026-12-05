import { expectTypeOf, test } from 'vitest';
import type { WebLink } from '../components';

test('WebLink icon is a nullable optional string', () => {
  // `icon` is `.nullable().optional()` in components.ts
  expectTypeOf<WebLink['icon']>().toEqualTypeOf<string | null | undefined>();
});
