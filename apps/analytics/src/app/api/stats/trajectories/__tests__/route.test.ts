import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services', () => ({ mainClickhouseClient: { query } }));

import { GET } from '../route';

const rows = (data: unknown[]) => ({ json: async () => data });

beforeEach(() => query.mockReset());

describe('GET /api/stats/trajectories', () => {
  it('maps visitorScore, null when a trajectory has no reactions', async () => {
    query
      .mockResolvedValueOnce(
        rows([
          {
            id: 'brain_a',
            timestamp: 't',
            totalReward: 1,
            length: 1,
            agent: 'x',
            visitorScore: 0.5,
          },
          {
            id: 'brain_b',
            timestamp: 't',
            totalReward: 0,
            length: 1,
            agent: 'x',
            visitorScore: null,
          },
          { id: 'brain_c', timestamp: 't', totalReward: 0, length: 1, agent: 'x' },
        ]),
      )
      .mockResolvedValueOnce(rows([]));
    const res = await GET(new Request('http://localhost/api/stats/trajectories'));
    const { data } = await res.json();
    expect(data.map((t: { visitorScore: number | null }) => t.visitorScore)).toEqual([
      0.5,
      null,
      null,
    ]);
  });

  it('keeps a score of 0 as 0', async () => {
    query
      .mockResolvedValueOnce(rows([{ id: 'brain_a', visitorScore: 0 }]))
      .mockResolvedValueOnce(rows([]));
    const { data } = await (
      await GET(new Request('http://localhost/api/stats/trajectories'))
    ).json();
    expect(data[0].visitorScore).toBe(0);
  });

  it('reads the reaction log with nulls for trajectories that have none', async () => {
    query.mockResolvedValue(rows([]));
    await GET(new Request('http://localhost/api/stats/trajectories'));
    const sql = query.mock.calls[0][0].query as string;
    expect(sql).toContain('analytics.visitor_reactions_log');
    expect(sql).toContain('argMax(score, at)');
    expect(sql).toContain('score IS NOT NULL');
    expect(sql).toContain('join_use_nulls = 1');
  });
});
