import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeStrapi } from '../../../../../__tests__/helpers/strapi';
import lifecycles from '../lifecycles';

type Row = Record<string, unknown>;

function install(rows: Row[] = []) {
  const made = makeStrapi({ rows });
  vi.stubGlobal('strapi', made.strapi);
  return made;
}

function update(data: Row, state?: unknown) {
  return { params: { data, where: { id: 1 } }, state };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('testimonial lifecycles', () => {
  it('beforeCreate defaults approvalStatus to Pending and sets submittedAt', async () => {
    const data: Row = {};
    await lifecycles.beforeCreate({ params: { data } });
    expect(data.approvalStatus).toBe('Pending');
    expect(data.submittedAt).toEqual(new Date('2026-12-06T10:00:00Z'));
  });

  it('beforeCreate keeps a given submittedAt', async () => {
    const submittedAt = new Date('2026-01-01T00:00:00Z');
    const data: Row = { submittedAt };
    await lifecycles.beforeCreate({ params: { data } });
    expect(data.submittedAt).toBe(submittedAt);
  });

  it('beforeCreate refuses publishedAt unless Approved', async () => {
    await expect(
      lifecycles.beforeCreate({ params: { data: { publishedAt: new Date() } } })
    ).rejects.toThrow('Cannot publish testimonial with status "Pending"');
    await expect(
      lifecycles.beforeCreate({
        params: { data: { publishedAt: new Date(), approvalStatus: 'Rejected' } },
      })
    ).rejects.toThrow('status "Rejected"');
    await expect(
      lifecycles.beforeCreate({
        params: { data: { publishedAt: new Date(), approvalStatus: 'Approved' } },
      })
    ).resolves.toBeUndefined();
  });

  it('beforeUpdate refuses publishing a Pending testimonial', async () => {
    install([{ id: 1, approvalStatus: 'Pending', publishedAt: null }]);
    await expect(lifecycles.beforeUpdate(update({ publishedAt: new Date() }))).rejects.toThrow(
      'Cannot publish testimonial with status "Pending"'
    );
  });

  it('beforeUpdate allows publishing when the same update approves it', async () => {
    install([{ id: 1, approvalStatus: 'Pending', publishedAt: null }]);
    const data: Row = { publishedAt: new Date(), approvalStatus: 'Approved' };
    await expect(lifecycles.beforeUpdate(update(data))).resolves.toBeUndefined();
    expect(data.approvedBy).toBe('system');
  });

  it('rejecting unpublishes and requires a reason', async () => {
    install([{ id: 1, approvalStatus: 'Approved', publishedAt: new Date() }]);
    await expect(lifecycles.beforeUpdate(update({ approvalStatus: 'Rejected' }))).rejects.toThrow(
      'Rejection reason is required'
    );

    const data: Row = { approvalStatus: 'Rejected', rejectionReason: 'spam' };
    await lifecycles.beforeUpdate(update(data));
    expect(data.publishedAt).toBeNull();
  });

  it('re-rejecting keeps the saved reason without a new one', async () => {
    // The fake returns whole rows; project them through `select` like the database does,
    // so the reason is only visible if beforeUpdate asks for it.
    const made = install([
      { id: 1, approvalStatus: 'Rejected', rejectionReason: 'spam', publishedAt: null },
    ]);
    const real = made.strapi.db.query;
    (made.strapi.db as { query: unknown }).query = (uid: string) => ({
      ...real(uid),
      findOne: async (params: { where: Row; select?: string[] }) => {
        const row = (await real(uid).findOne(params)) as Row | null;
        if (!row || !params.select) return row;
        return Object.fromEntries(params.select.map((key) => [key, row[key]]));
      },
    });
    await expect(
      lifecycles.beforeUpdate(update({ approvalStatus: 'Rejected' }))
    ).resolves.toBeUndefined();
  });

  it('re-rejecting with an empty saved reason and none sent still throws', async () => {
    install([{ id: 1, approvalStatus: 'Rejected', rejectionReason: '', publishedAt: null }]);
    await expect(lifecycles.beforeUpdate(update({ approvalStatus: 'Rejected' }))).rejects.toThrow(
      'Rejection reason is required'
    );
  });

  it('approving records approvedBy from event.state.user, else "system", and approvedAt', async () => {
    install([{ id: 1, approvalStatus: 'Pending', publishedAt: null }]);

    const withEmail: Row = { approvalStatus: 'Approved' };
    await lifecycles.beforeUpdate(update(withEmail, { user: { email: 'a@x.dev', username: 'a' } }));
    expect(withEmail.approvedBy).toBe('a@x.dev');
    expect(withEmail.approvedAt).toEqual(new Date('2026-12-06T10:00:00Z'));

    const withUsername: Row = { approvalStatus: 'Approved' };
    await lifecycles.beforeUpdate(update(withUsername, { user: { username: 'bob' } }));
    expect(withUsername.approvedBy).toBe('bob');

    const anonymous: Row = { approvalStatus: 'Approved' };
    await lifecycles.beforeUpdate(update(anonymous));
    expect(anonymous.approvedBy).toBe('system');
  });

  it('re-approving an Approved testimonial leaves approval metadata alone', async () => {
    install([{ id: 1, approvalStatus: 'Approved', publishedAt: null }]);
    const data: Row = { approvalStatus: 'Approved' };
    await lifecycles.beforeUpdate(update(data));
    expect(data).not.toHaveProperty('approvedBy');
  });

  it('Approved cannot go back to Pending', async () => {
    install([{ id: 1, approvalStatus: 'Approved', publishedAt: null }]);
    await expect(lifecycles.beforeUpdate(update({ approvalStatus: 'Pending' }))).rejects.toThrow(
      'Cannot move testimonial from Approved back to Pending'
    );
  });

  it('Rejected to Approved clears rejectionReason', async () => {
    install([{ id: 1, approvalStatus: 'Rejected', publishedAt: null }]);
    const data: Row = { approvalStatus: 'Approved', rejectionReason: 'old' };
    await lifecycles.beforeUpdate(update(data));
    expect(data.rejectionReason).toBeNull();
  });

  it('beforeUpdate on a missing row does nothing', async () => {
    install([]);
    const data: Row = { approvalStatus: 'Approved', publishedAt: new Date() };
    const before = { ...data };
    await expect(lifecycles.beforeUpdate(update(data))).resolves.toBeUndefined();
    expect(data).toEqual(before);
  });

  it('afterUpdate logs status and publish changes', async () => {
    const { strapi } = install();
    const log = vi.mocked(strapi.log.info);

    await lifecycles.afterUpdate({
      result: { id: 7, approvalStatus: 'Approved', approvedBy: 'a@x.dev', publishedAt: new Date() },
      params: { data: { approvalStatus: 'Approved', publishedAt: new Date() } },
    });
    expect(log).toHaveBeenCalledWith(
      'Testimonial #7 approval status changed to: Approved by a@x.dev'
    );
    expect(log).toHaveBeenCalledWith('Testimonial #7 published');

    log.mockClear();
    await lifecycles.afterUpdate({
      result: { id: 7, publishedAt: null },
      params: { data: { publishedAt: null } },
    });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('Testimonial #7 unpublished');

    log.mockClear();
    await lifecycles.afterUpdate({ result: { id: 7 }, params: { data: { quote: 'x' } } });
    expect(log).not.toHaveBeenCalled();
  });

  it('beforeDelete warns only for Approved', async () => {
    const { strapi } = install([
      { id: 1, approvalStatus: 'Approved', author: 'Ada' },
      { id: 2, approvalStatus: 'Pending', author: 'Bo' },
    ]);
    const warn = vi.mocked(strapi.log.warn);

    await lifecycles.beforeDelete({ params: { where: { id: 2 } } });
    await lifecycles.beforeDelete({ params: { where: { id: 99 } } });
    expect(warn).not.toHaveBeenCalled();

    await lifecycles.beforeDelete({ params: { where: { id: 1 } } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('Deleting approved testimonial #1 from Ada');
  });
});
