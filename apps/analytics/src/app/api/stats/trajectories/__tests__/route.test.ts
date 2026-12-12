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

  it('reads the newest reaction row, null included, so a withdrawn rating is empty', async () => {
    query.mockResolvedValue(rows([]));
    await GET(new Request('http://localhost/api/stats/trajectories'));
    const sql = query.mock.calls[0][0].query as string;
    expect(sql).toContain('analytics.visitor_reactions_log');
    expect(sql).toContain('tupleElement(argMax(tuple(score), at), 1) AS visitorScore');
    expect(sql).not.toContain('score IS NOT NULL');
    expect(sql).toContain('join_use_nulls = 1');
  });

  it('keeps the confirm step (index 100) out of length, R and the step list', async () => {
    const step = (n: number, reward: number) => ({
      trajectory_id: 'brain_a',
      step: n,
      observation: '{}',
      action: n === 100 ? 'VISITOR_REACTION_CONFIRMED' : 'A',
      reward,
      metadata: '{}',
    });
    query
      .mockResolvedValueOnce(rows([{ id: 'brain_a', totalReward: 2.5, length: 5 }]))
      .mockResolvedValueOnce(rows([0, 1, 2, 3, 4].map((n) => step(n, 0.5)).concat(step(100, 1))));
    const { data } = await (
      await GET(new Request('http://localhost/api/stats/trajectories'))
    ).json();
    expect(data[0].steps.map((s: { step: number }) => s.step)).toEqual([0, 1, 2, 3, 4]);
    expect(data[0].length).toBe(5);
    expect(data[0].totalReward).toBe(2.5);
    const [list, steps] = query.mock.calls.map((c) => c[0].query as string);
    // Both the list (length, R) and the steps query leave the confirm step out.
    expect(list).toContain('WHERE step_index < 100');
    expect(steps.match(/step_index < 100/g)).toHaveLength(2);
  });
});
