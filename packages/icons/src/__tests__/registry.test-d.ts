import type { IconComponent } from '@aazucena/types';
import { expectTypeOf, test } from 'vitest';
import { getIconComponent } from '../registry';

test('getIconComponent returns IconComponent', () => {
  expectTypeOf(getIconComponent).returns.toEqualTypeOf<IconComponent>();
});
