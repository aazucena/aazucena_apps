import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as queries from '../../utils/queries';

vi.mock('../../utils/queries', () => ({
  approveTestimonial: vi.fn(),
  rejectTestimonial: vi.fn(),
  publishTestimonial: vi.fn(),
  unpublishTestimonial: vi.fn(),
  getPendingTestimonials: vi.fn(),
  getApprovalStatistics: vi.fn(),
}));

// The controller wraps itself in factories.createCoreController; hand back the plain object.
vi.mock('@strapi/strapi', () => ({
  factories: {
    createCoreController: (
      _uid: string,
      build: (deps: { strapi: unknown }) => Record<string, unknown>
    ) => build({ strapi: { fake: true } }),
  },
}));

type Handler = (ctx: Ctx) => Promise<unknown>;

interface Ctx {
  params: Record<string, string>;
  request: { body: Record<string, unknown> };
  state: { user?: { email?: string; username?: string } };
  send: ReturnType<typeof vi.fn>;
  unauthorized: ReturnType<typeof vi.fn>;
  notFound: ReturnType<typeof vi.fn>;
  badRequest: ReturnType<typeof vi.fn>;
  throw: ReturnType<typeof vi.fn>;
}

function makeCtx(overrides: Partial<Ctx> = {}): Ctx {
  return {
    params: { id: '5' },
    request: { body: {} },
    state: {},
    send: vi.fn((body: unknown) => body),
    unauthorized: vi.fn(),
    notFound: vi.fn(),
    badRequest: vi.fn(),
    throw: vi.fn(),
    ...overrides,
  };
}

async function controller() {
  const mod = await import('../testimonial-actions');
  return mod.default as unknown as Record<
    'findPending' | 'approve' | 'reject' | 'publish' | 'unpublish',
    Handler
  >;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('testimonial actions controller', () => {
  it('approve and reject need a logged-in user', async () => {
    const c = await controller();
    const approveCtx = makeCtx();
    await c.approve(approveCtx);
    expect(approveCtx.unauthorized).toHaveBeenCalledTimes(1);

    const rejectCtx = makeCtx({ request: { body: { rejectionReason: 'spam' } } });
    await c.reject(rejectCtx);
    expect(rejectCtx.unauthorized).toHaveBeenCalledTimes(1);

    expect(queries.approveTestimonial).not.toHaveBeenCalled();
    expect(queries.rejectTestimonial).not.toHaveBeenCalled();
  });

  it('reject needs a non-blank reason', async () => {
    const c = await controller();
    for (const body of [{}, { rejectionReason: '' }, { rejectionReason: '   ' }]) {
      const ctx = makeCtx({ request: { body }, state: { user: { email: 'a@x.dev' } } });
      await c.reject(ctx);
      expect(ctx.badRequest).toHaveBeenCalledWith('Rejection reason is required');
    }
    expect(queries.rejectTestimonial).not.toHaveBeenCalled();
  });

  it("approve passes the user's email, else username", async () => {
    const c = await controller();
    vi.mocked(queries.approveTestimonial).mockResolvedValue({ id: 5 });

    await c.approve(makeCtx({ state: { user: { email: 'a@x.dev', username: 'ada' } } }));
    expect(queries.approveTestimonial).toHaveBeenLastCalledWith({ fake: true }, '5', 'a@x.dev');

    await c.approve(makeCtx({ state: { user: { username: 'ada' } } }));
    expect(queries.approveTestimonial).toHaveBeenLastCalledWith({ fake: true }, '5', 'ada');
  });

  it('reject passes the reason and the reviewer', async () => {
    const c = await controller();
    vi.mocked(queries.rejectTestimonial).mockResolvedValue({ id: 5 });
    const ctx = makeCtx({
      request: { body: { rejectionReason: 'spam' } },
      state: { user: { email: 'a@x.dev' } },
    });
    await c.reject(ctx);
    expect(queries.rejectTestimonial).toHaveBeenCalledWith({ fake: true }, '5', 'spam', 'a@x.dev');
    expect(ctx.send).toHaveBeenCalledWith({
      data: { id: 5 },
      message: 'Testimonial #5 rejected successfully',
    });
  });

  it('findPending returns data and meta.count', async () => {
    const c = await controller();
    vi.mocked(queries.getPendingTestimonials).mockResolvedValue([{ id: 1 }, { id: 2 }]);
    const ctx = makeCtx();
    await c.findPending(ctx);
    expect(queries.getPendingTestimonials).toHaveBeenCalledWith(
      { fake: true },
      { populate: ['avatar'] }
    );
    expect(ctx.send).toHaveBeenCalledWith({ data: [{ id: 1 }, { id: 2 }], meta: { count: 2 } });
  });

  it('publish turns a helper error into a 400', async () => {
    const c = await controller();
    vi.mocked(queries.publishTestimonial).mockRejectedValue(
      new Error('Cannot publish testimonial #5.')
    );
    const ctx = makeCtx({ state: { user: { email: 'a@x.dev' } } });
    await c.publish(ctx);
    expect(ctx.throw).toHaveBeenCalledWith(400, 'Cannot publish testimonial #5.');
  });

  const USER = { user: { email: 'a@x.dev' } };

  it.each([
    ['approve', 'approveTestimonial', {}],
    ['reject', 'rejectTestimonial', { rejectionReason: 'spam' }],
    ['publish', 'publishTestimonial', {}],
    ['unpublish', 'unpublishTestimonial', {}],
  ] as const)('%s of an unknown id is a 404', async (action, query, body) => {
    const c = await controller();
    vi.mocked(queries[query]).mockResolvedValue(null);
    const ctx = makeCtx({ params: { id: '404' }, request: { body }, state: USER });
    await c[action](ctx);
    expect(ctx.notFound).toHaveBeenCalledWith('Testimonial #404 not found');
    expect(ctx.send).not.toHaveBeenCalled();
    expect(ctx.throw).not.toHaveBeenCalled();
  });

  it('publish and unpublish need a logged-in user', async () => {
    const c = await controller();
    vi.mocked(queries.publishTestimonial).mockResolvedValue({ id: 5 });
    vi.mocked(queries.unpublishTestimonial).mockResolvedValue({ id: 5 });

    const publishCtx = makeCtx();
    await c.publish(publishCtx);
    expect(publishCtx.unauthorized).toHaveBeenCalledWith(
      'You must be authenticated to publish testimonials'
    );

    const unpublishCtx = makeCtx();
    await c.unpublish(unpublishCtx);
    expect(unpublishCtx.unauthorized).toHaveBeenCalledWith(
      'You must be authenticated to unpublish testimonials'
    );

    expect(queries.publishTestimonial).not.toHaveBeenCalled();
    expect(queries.unpublishTestimonial).not.toHaveBeenCalled();
    expect(publishCtx.send).not.toHaveBeenCalled();
    expect(unpublishCtx.send).not.toHaveBeenCalled();
  });

  it('publish of an unapproved testimonial is still a 400', async () => {
    const c = await controller();
    vi.mocked(queries.publishTestimonial).mockRejectedValue(
      new Error('Cannot publish testimonial #5. Status is "Pending" but must be "Approved"')
    );
    const ctx = makeCtx({ state: USER });
    await c.publish(ctx);
    expect(ctx.throw).toHaveBeenCalledWith(400, expect.stringContaining('must be "Approved"'));
    expect(ctx.notFound).not.toHaveBeenCalled();
  });
});
