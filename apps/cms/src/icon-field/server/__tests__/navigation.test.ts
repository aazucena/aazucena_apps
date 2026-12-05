import { describe, expect, it, vi } from 'vitest';
import type { Core } from '@strapi/strapi';
import { NAVIGATION_ITEM_UID, registerNavigationIconCheck } from '../navigation';

type Subscriber = {
  models: string[];
  beforeCreate: (event: { params: { data?: unknown } }) => void;
  beforeUpdate: (event: { params: { data?: unknown } }) => void;
};

function setup() {
  const subscribe = vi.fn<(subscriber: Subscriber) => void>();
  const strapi = { db: { lifecycles: { subscribe } } } as unknown as Core.Strapi;
  registerNavigationIconCheck(strapi);
  const subscriber = subscribe.mock.calls[0]![0];
  return { subscribe, subscriber };
}

describe('registerNavigationIconCheck', () => {
  it('subscribes to navigation item creates and updates', () => {
    const { subscribe, subscriber } = setup();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(subscriber.models).toEqual([NAVIGATION_ITEM_UID]);
    expect(NAVIGATION_ITEM_UID).toBe('plugin::navigation.navigation-item');
  });

  it('refuses an unknown icon on create and on update, naming the field and the value', () => {
    const { subscriber } = setup();
    for (const hook of [subscriber.beforeCreate, subscriber.beforeUpdate]) {
      let error: unknown;
      try {
        hook({ params: { data: { title: 'Projects', additionalFields: { icon: 'Brifcase' } } } });
      } catch (caught) {
        error = caught;
      }
      expect(error).toMatchObject({
        name: 'ValidationError',
        message: expect.stringContaining('additionalFields.icon'),
      });
      expect((error as Error).message).toContain('"Brifcase"');
    }
  });

  it('lets valid, legacy and missing icons through', () => {
    const { subscriber } = setup();
    for (const data of [
      { additionalFields: { icon: 'Briefcase' } },
      { additionalFields: { icon: 'clock-circle' } },
      { additionalFields: {} },
      { title: 'only a title' },
      undefined,
    ]) {
      expect(() => subscriber.beforeCreate({ params: { data } })).not.toThrow();
      expect(() => subscriber.beforeUpdate({ params: { data } })).not.toThrow();
    }
  });
});
