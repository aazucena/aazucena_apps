import { describe, expect, it } from 'vitest';
import lifecycles from '../lifecycles';

const create = (data: Record<string, unknown>) => lifecycles.beforeCreate({ params: { data } });
const update = (data: Record<string, unknown>) => lifecycles.beforeUpdate({ params: { data } });

describe('preloader lifecycles', () => {
  it.each([
    ['create', create],
    ['update', update],
  ])('min must be below max display time on %s', async (_name, run) => {
    await expect(run({ minDisplayTime: 3000, maxDisplayTime: 3000 })).rejects.toThrow(
      'minDisplayTime (3000ms) must be less than maxDisplayTime (3000ms)'
    );
    await expect(run({ minDisplayTime: 4000, maxDisplayTime: 3000 })).rejects.toThrow(
      'must be less than'
    );
  });

  it('compares zero display times too', async () => {
    await expect(create({ minDisplayTime: 0, maxDisplayTime: 0 })).rejects.toThrow(
      'minDisplayTime (0ms) must be less than maxDisplayTime (0ms)'
    );
    await expect(create({ minDisplayTime: 0, maxDisplayTime: 1000 })).resolves.toBeUndefined();
  });

  it('skips the display time rule when either value is missing', async () => {
    // beforeUpdate only sees the fields in the request; a lone value is not compared.
    await expect(create({ minDisplayTime: 5000 })).resolves.toBeUndefined();
    await expect(update({ maxDisplayTime: 0 })).resolves.toBeUndefined();
    await expect(create({ minDisplayTime: null, maxDisplayTime: 0 })).resolves.toBeUndefined();
  });

  it('duplicate loading step ids are refused, naming the ids', async () => {
    await expect(
      create({ loadingSteps: [{ id: 1 }, { id: 2 }, { id: 2 }, { id: 3 }, { id: 3 }] })
    ).rejects.toThrow('Duplicate loading step IDs found: 2, 3.');
  });

  it('invalid themeOverrides JSON is refused', async () => {
    await expect(create({ themeOverrides: '{not json' })).rejects.toThrow(
      'Invalid JSON in themeOverrides field'
    );
  });

  it('valid data passes on create and update', async () => {
    const data = {
      minDisplayTime: 500,
      maxDisplayTime: 3000,
      loadingSteps: [{ id: 1 }, { id: 2 }],
      themeOverrides: '{"accent":"red"}',
    };
    await expect(create(data)).resolves.toBeUndefined();
    await expect(update(data)).resolves.toBeUndefined();
    await expect(create({ themeOverrides: { accent: 'red' } })).resolves.toBeUndefined();
  });
});
