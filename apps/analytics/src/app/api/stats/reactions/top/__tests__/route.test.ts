import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services', () => ({ mainClickhouseClient: { query } }));

import { GET } from '../route';

const req = () => new Request('http://localhost/api/stats/reactions/top');

beforeEach(() => {
  query.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/stats/reactions/top', () => {
  it('returns at most 8 emoji with numeric counts and the cache header', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ emoji: `e${i}`, count: String(20 - i) }));
    query.mockResolvedValue({ json: async () => many });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(
      'public, s-maxage=3600, stale-while-revalidate=86400',
    );
    const { emojis } = await res.json();
    expect(emojis).toHaveLength(8);
    expect(emojis[0]).toEqual({ emoji: 'e0', count: 20 });
  });

  it('asks for adds in the last 30 days, top 8, ties on the emoji', async () => {
    query.mockResolvedValue({ json: async () => [] });
    await GET(req());
    const sql = query.mock.calls[0][0].query as string;
    expect(sql).toContain("action = 'add'");
    expect(sql).toContain('INTERVAL 30 DAY');
    expect(sql).toContain('LIMIT 8');
    expect(sql).toContain('ORDER BY count DESC, emoji ASC');
  });

  it('counts one vote per answer per emoji, not raw add rows', async () => {
    query.mockResolvedValue({ json: async () => [] });
    await GET(req());
    const sql = query.mock.calls[0][0].query as string;
    expect(sql).toContain('uniqExact(trajectory_id) AS count');
    expect(sql).not.toContain('count()');
  });

  it('returns an empty list with status 200 when ClickHouse throws', async () => {
    query.mockRejectedValue(new Error('down'));
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ emojis: [] });
  });
});
