import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Core } from '@strapi/strapi';
import { makeStrapi, toCore } from '../../__tests__/helpers/strapi';

const UID = 'api::article.article';
const contentTypes = {
  [UID]: { attributes: { title: { type: 'string' }, slug: { type: 'uid', targetField: 'title' } } },
  'api::plain.plain': { attributes: { title: { type: 'string' } } },
  'plugin::users-permissions.user': {
    attributes: { name: { type: 'string' }, slug: { type: 'uid', targetField: 'name' } },
  },
};

interface Ctx {
  request: { method: string };
  status: number;
  params: { model?: string };
  response: { body?: { data?: { id?: unknown; documentId?: unknown; locale?: unknown } } };
}

function makeCtx(overrides: Partial<Ctx> = {}): Ctx {
  return {
    request: { method: 'POST' },
    status: 200,
    params: { model: UID },
    response: { body: { data: { id: 1, documentId: 'doc-1' } } },
    ...overrides,
  };
}

async function run(rows: Record<string, unknown>[], ctx: Ctx) {
  vi.resetModules();
  const { default: middleware } = await import('../slug-generator');
  const made = makeStrapi({ rows, contentTypes });
  const handler = middleware({}, { strapi: toCore(made.strapi) as Core.Strapi });
  await handler(ctx, async () => undefined);
  await vi.runAllTimersAsync();
  return made;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('slug-generator middleware', () => {
  it('slugifies the target field on a successful POST', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'Héllo, World!', slug: null };
    const { strapi, calls } = await run([row], makeCtx());
    expect(calls.map((c) => c.method)).toEqual(['documents.findOne', 'documents.update']);
    expect(strapi.log.info).toHaveBeenCalledWith(expect.stringContaining('"hello-world"'));
  });

  it('writes the slug to the row', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'Héllo, World!', slug: '' };
    await run([row], makeCtx());
    expect(row.slug).toBe('hello-world');
  });

  it('also runs on PUT', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'A Title', slug: null as string | null };
    await run([row], makeCtx({ request: { method: 'PUT' } }));
    expect(row.slug).toBe('a-title');
  });

  it('leaves an existing slug alone', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'New Title', slug: 'kept' };
    const { calls } = await run([row], makeCtx());
    expect(row.slug).toBe('kept');
    expect(calls.map((c) => c.method)).toEqual(['documents.findOne']);
  });

  it('leaves the slug empty when the source field is empty', async () => {
    const row = { id: 1, documentId: 'doc-1', title: '', slug: null };
    const { calls } = await run([row], makeCtx());
    expect(calls.map((c) => c.method)).toEqual(['documents.findOne']);
  });

  it.each([
    ['a GET', { request: { method: 'GET' } }],
    ['an error status', { status: 400 }],
    ['an unknown uid', { params: { model: 'api::other.other' } }],
    ['a content type without a uid field', { params: { model: 'api::plain.plain' } }],
    ['a non-api content type', { params: { model: 'plugin::users-permissions.user' } }],
    ['a missing model param', { params: {} }],
    ['a response without data.documentId', { response: { body: { data: { id: 1 } } } }],
  ])('skips %s', async (_name, overrides) => {
    const row = { id: 1, documentId: 'doc-1', title: 'Title', slug: null };
    const { calls } = await run([row], makeCtx(overrides as Partial<Ctx>));
    expect(calls).toEqual([]);
    expect(row.slug).toBeNull();
  });

  it('logs and swallows a failed update', async () => {
    // The row is missing, so entity is null and `entity[slugConfig.to]` throws a TypeError.
    const { strapi } = await run([], makeCtx());
    expect(strapi.log.error).toHaveBeenCalledWith(
      expect.stringContaining(`Slug generation failed for ${UID}:doc-1`),
      expect.any(TypeError)
    );
  });

  it('looks the entity up by documentId, not the numeric id, and writes the slug to the draft', async () => {
    // A Strapi 5 content-manager response carries a numeric `id` and a string `documentId`
    // (https://github.com/strapi/documentation/blob/main/docusaurus/docs/snippets/id-in-responses.md).
    // The admin routes name the content type `:model`, so the uid is ctx.params.model.
    const row = { id: 7, documentId: 'abc123', title: 'Title', slug: null as string | null };
    const ctx = makeCtx({ response: { body: { data: { id: 7, documentId: 'abc123' } } } });
    const { calls, strapi } = await run([row], ctx);
    expect(calls).toEqual([
      { method: 'documents.findOne', uid: UID, args: { documentId: 'abc123' } },
      {
        method: 'documents.update',
        uid: UID,
        args: { documentId: 'abc123', data: { slug: 'title' } },
      },
    ]);
    expect(row.slug).toBe('title');
    expect(strapi.log.error).not.toHaveBeenCalled();
  });

  it('does not read a `uid` route param, which no Strapi route sets', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'Title', slug: null };
    const ctx = makeCtx({ params: { uid: UID } } as unknown as Partial<Ctx>);
    const { calls } = await run([row], ctx);
    expect(calls).toEqual([]);
  });

  it('looks up and updates the entry in the locale it was saved in', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'Titre', slug: null as string | null };
    const ctx = makeCtx({
      response: { body: { data: { id: 1, documentId: 'doc-1', locale: 'fr' } } },
    });
    const { calls } = await run([row], ctx);
    expect(calls).toEqual([
      { method: 'documents.findOne', uid: UID, args: { documentId: 'doc-1', locale: 'fr' } },
      {
        method: 'documents.update',
        uid: UID,
        args: { documentId: 'doc-1', locale: 'fr', data: { slug: 'titre' } },
      },
    ]);
  });

  it('sends no locale when the response has none', async () => {
    const row = { id: 1, documentId: 'doc-1', title: 'Title', slug: null };
    const { calls } = await run([row], makeCtx());
    expect(calls[0]!.args).toEqual({ documentId: 'doc-1' });
    expect(calls[1]!.args).toEqual({ documentId: 'doc-1', data: { slug: 'title' } });
  });
});
