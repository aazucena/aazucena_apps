import { describe, expect, it } from 'vitest';
import { makeStrapi, toCore } from '../../../../__tests__/helpers/strapi';
import {
  approveTestimonial,
  getApprovalStatistics,
  getPendingTestimonials,
  publishTestimonial,
  rejectTestimonial,
  unpublishTestimonial,
} from '../queries';

const published = new Date('2026-12-01T00:00:00Z');

describe('testimonial queries', () => {
  it('getPendingTestimonials asks only for Pending, newest first', async () => {
    const { strapi, calls } = makeStrapi({
      rows: [
        { id: 1, approvalStatus: 'Pending' },
        { id: 2, approvalStatus: 'Approved' },
      ],
    });
    const result = await getPendingTestimonials(toCore(strapi), { populate: ['avatar'] });
    expect(result).toEqual([{ id: 1, approvalStatus: 'Pending' }]);
    expect(calls).toEqual([
      {
        method: 'findMany',
        uid: 'api::testimonial.testimonial',
        args: {
          where: { approvalStatus: 'Pending' },
          orderBy: { submittedAt: 'desc' },
          populate: ['avatar'],
        },
      },
    ]);
  });

  it('getApprovalStatistics counts each state and the approval rate', async () => {
    const { strapi } = makeStrapi({
      rows: [
        { id: 1, approvalStatus: 'Pending' },
        { id: 2, approvalStatus: 'Pending' },
        { id: 3, approvalStatus: 'Approved', publishedAt: published },
        { id: 4, approvalStatus: 'Approved', publishedAt: published },
        { id: 5, approvalStatus: 'Approved', publishedAt: null },
        { id: 6, approvalStatus: 'Rejected' },
      ],
    });
    expect(await getApprovalStatistics(toCore(strapi))).toEqual({
      total: 6,
      pending: 2,
      approved: 3,
      rejected: 1,
      published: 2,
      beingEdited: 1,
      approvalRate: '50.00',
    });
  });

  it("getApprovalStatistics with no rows gives zeros and '0.00'", async () => {
    const { strapi } = makeStrapi();
    expect(await getApprovalStatistics(toCore(strapi))).toEqual({
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      published: 0,
      beingEdited: 0,
      approvalRate: '0.00',
    });
  });

  it('publishTestimonial refuses an unknown id and a non-Approved row', async () => {
    const { strapi } = makeStrapi({ rows: [{ id: 1, approvalStatus: 'Pending' }] });
    await expect(publishTestimonial(toCore(strapi), 9)).rejects.toThrow('Testimonial #9 not found');
    await expect(publishTestimonial(toCore(strapi), 1)).rejects.toThrow(
      'Status is "Pending" but must be "Approved"'
    );
  });

  it('publishTestimonial sets publishedAt on an Approved row', async () => {
    const row = { id: 1, approvalStatus: 'Approved', publishedAt: null };
    const { strapi } = makeStrapi({ rows: [row] });
    await publishTestimonial(toCore(strapi), 1);
    expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('approveTestimonial records who approved', async () => {
    const row: Record<string, unknown> = { id: 1, approvalStatus: 'Pending' };
    const { strapi } = makeStrapi({ rows: [row] });
    await approveTestimonial(toCore(strapi), 1, 'a@x.dev');
    expect(row).toMatchObject({ approvalStatus: 'Approved', approvedBy: 'a@x.dev' });
    expect(row.approvedAt).toBeInstanceOf(Date);
  });

  it('rejectTestimonial unpublishes', async () => {
    const row: Record<string, unknown> = {
      id: 1,
      approvalStatus: 'Approved',
      publishedAt: published,
    };
    const { strapi } = makeStrapi({ rows: [row] });
    await rejectTestimonial(toCore(strapi), 1, 'spam', 'a@x.dev');
    expect(row).toMatchObject({
      approvalStatus: 'Rejected',
      rejectionReason: 'spam',
      approvedBy: 'a@x.dev',
      publishedAt: null,
    });
  });

  it('unpublishTestimonial clears publishedAt and keeps the approval status', async () => {
    const row: Record<string, unknown> = {
      id: 1,
      approvalStatus: 'Approved',
      publishedAt: published,
    };
    const { strapi } = makeStrapi({ rows: [row] });
    await unpublishTestimonial(toCore(strapi), 1);
    expect(row).toMatchObject({ approvalStatus: 'Approved', publishedAt: null });
  });
});
