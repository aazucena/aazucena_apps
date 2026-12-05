import { describe, expect, it, vi } from 'vitest';
import type { Core } from '@strapi/strapi';
import { registerIconField } from '../register';

function fakeStrapi() {
  const fields: Record<string, unknown> = {};
  const register = vi.fn((field: { name: string }) => {
    const uid = `global::${field.name}`;
    if (uid in fields) throw new Error(`Custom field: '${uid}' has already been registered`);
    fields[uid] = field;
  });
  const strapi = {
    get: (name: string) => (name === 'custom-fields' ? { getAll: () => fields } : undefined),
    customFields: { register },
  } as unknown as Core.Strapi;
  return { strapi, register };
}

describe('registerIconField', () => {
  it('registers global::icon as text once, however often it is called', () => {
    const { strapi, register } = fakeStrapi();
    registerIconField(strapi);
    registerIconField(strapi);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({ name: 'icon', type: 'text' });
  });
});
