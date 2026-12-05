import { describe, expect, it, vi } from 'vitest';
import type { SchemaLookup } from '../../shared/validate';
import { createIconMiddleware, type FindDraft } from '../middleware';
import { makeContext, makeNext } from './helpers/middleware-context';

const schemas: Record<string, { attributes: Record<string, unknown> }> = {
  'api::page.page': {
    attributes: {
      title: { type: 'string' },
      icon: { type: 'text', customField: 'global::icon' },
      links: { type: 'component', repeatable: true, component: 'shared.link' },
    },
  },
  'shared.link': { attributes: { icon: { type: 'text', customField: 'global::icon' } } },
  'api::plain.plain': { attributes: { title: { type: 'string' } } },
};
const getSchema: SchemaLookup = (uid) => schemas[uid];
const names: ReadonlySet<string> = new Set(['Heart', 'Kofi']);

const legacySvg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M1 1h2"/></svg>';
const source = { documentId: 'src1', icon: legacySvg, links: [{ id: 7, icon: legacySvg }] };

function setup(stored: Record<string, unknown> | null = source) {
  const findDraft = vi.fn<FindDraft>(async () => stored);
  const next = vi.fn(async () => ({ ok: true }));
  const middleware = createIconMiddleware({ getSchema, findDraft, names });
  const run = (action: string, params: Record<string, unknown>, uid = 'api::page.page') =>
    middleware(makeContext({ uid, action, params }), makeNext(next));
  return { findDraft, next, run };
}

describe('icon middleware', () => {
  it('clone with an unknown icon is rejected', async () => {
    const { run, next, findDraft } = setup();
    await expect(
      run('clone', {
        documentId: 'src1',
        locale: 'en',
        data: { icon: 'NotAnIcon', links: [{ id: 7, icon: legacySvg }] },
      })
    ).rejects.toMatchObject({ name: 'ValidationError', message: expect.stringContaining('icon') });
    expect(findDraft).toHaveBeenCalledWith('api::page.page', 'src1', 'en', expect.any(Object));
    expect(next).not.toHaveBeenCalled();
  });

  it('clone copying an unchanged legacy value is accepted', async () => {
    const { run, next } = setup();
    await expect(
      run('clone', {
        documentId: 'src1',
        data: { title: 'Copy', icon: legacySvg, links: [{ id: 7, icon: legacySvg }] },
      })
    ).resolves.toEqual({ ok: true });
    expect(next).toHaveBeenCalledOnce();
  });

  it('publish is never validated', async () => {
    const { run, next, findDraft } = setup();
    for (const action of [
      'publish',
      'unpublish',
      'discardDraft',
      'findOne',
      'findMany',
      'delete',
    ]) {
      await run(action, { documentId: 'src1', data: { icon: 'NotAnIcon' } });
    }
    expect(next).toHaveBeenCalledTimes(6);
    expect(findDraft).not.toHaveBeenCalled();
  });

  it('update compares with the stored draft and create with nothing', async () => {
    const { run, findDraft } = setup();
    await expect(run('update', { documentId: 'src1', data: { icon: legacySvg } })).resolves.toEqual(
      { ok: true }
    );
    await expect(run('create', { data: { icon: legacySvg } })).rejects.toMatchObject({
      name: 'ValidationError',
    });
    expect(findDraft).toHaveBeenCalledTimes(1);
  });

  it('falls back to the default locale draft when the locale has none', async () => {
    const findDraft = vi.fn<FindDraft>(async (_uid, _id, locale) => (locale ? null : source));
    const next = vi.fn(async () => ({ ok: true }));
    const middleware = createIconMiddleware({ getSchema, findDraft, names });
    await middleware(
      makeContext({
        uid: 'api::page.page',
        action: 'update',
        params: { documentId: 'src1', locale: 'fr', data: { icon: legacySvg } },
      }),
      makeNext(next)
    );
    expect(findDraft).toHaveBeenNthCalledWith(
      2,
      'api::page.page',
      'src1',
      undefined,
      expect.any(Object)
    );
    expect(next).toHaveBeenCalledOnce();
  });

  it('passes types without icons straight through', async () => {
    const { run, next, findDraft } = setup();
    await run('clone', { documentId: 'p1', data: { title: 'x' } }, 'api::plain.plain');
    expect(next).toHaveBeenCalledOnce();
    expect(findDraft).not.toHaveBeenCalled();
  });
});
