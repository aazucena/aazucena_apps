import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services', () => ({
  ingestClickhouseClient: { insert },
  calculateAiCost: () => 0,
  calculateHypotheticalCost: () => 0,
}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (work: unknown) => work,
}));

import { NextRequest } from 'next/server';
import { POST } from '../route';

const SECRET = 'test-ingest-secret';

const change = {
  type: 'visitor_reaction',
  trajectory_id: 'brain_abc',
  visitor_hash: '0123456789abcdef',
  emoji: '🔥',
  action: 'add',
  meaning: null,
  tone: null,
  score: 0.5,
};
const confirm = {
  ...change,
  emoji: null,
  action: 'confirm',
  meaning: 'It cleared it up',
  tone: 'positive',
  score: null,
};

const post = (body: unknown) =>
  POST(
    new NextRequest('http://localhost:3000/api/ingest', {
      method: 'POST',
      headers: {
        'x-secret-key': SECRET,
        'x-forwarded-for': '203.0.113.9',
        'x-vercel-ip-country': 'PH',
        'user-agent': 'engine',
      },
      body: JSON.stringify(body),
    }),
  );

/** The rows written to the reaction log (the Bronze insert goes to raw_ingest). */
const logRows = () =>
  insert.mock.calls
    .filter(([arg]) => arg.table === 'analytics.visitor_reactions_log')
    .flatMap(([arg]) => arg.values);

beforeEach(() => {
  vi.stubEnv('INGESTION_SECRET_KEY', SECRET);
  insert.mockReset();
  insert.mockResolvedValue(undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('POST /api/ingest visitor_reaction', () => {
  it('inserts one row with only the log columns and no ip_address', async () => {
    const res = await post(change);
    expect(res.status).toBe(200);
    const rows = logRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      trajectory_id: 'brain_abc',
      visitor_hash: '0123456789abcdef',
      emoji: '🔥',
      action: 'add',
      meaning: '',
      tone: '',
      score: 0.5,
    });
    expect(rows[0]).not.toHaveProperty('ip_address');
    expect(rows[0]).not.toHaveProperty('country');
  });

  it('stores a confirm with an empty emoji and a null score', async () => {
    expect((await post(confirm)).status).toBe(200);
    expect(logRows()[0]).toMatchObject({
      emoji: '',
      action: 'confirm',
      meaning: 'It cleared it up',
      tone: 'positive',
      score: null,
    });
  });

  it.each([
    ['a bad tone', { tone: 'angry' }],
    ['a 33-character emoji', { emoji: 'a'.repeat(33) }],
    ['a score of 2', { score: 2 }],
    ['a score of -1.5', { score: -1.5 }],
    ['an unknown action', { action: 'delete' }],
    ['a short visitor hash', { visitor_hash: 'abc' }],
    ['a non-hex visitor hash', { visitor_hash: 'zzzzzzzzzzzzzzzz' }],
    ['a 101-character meaning', { meaning: 'm'.repeat(101) }],
  ])('rejects %s with 400 and no insert', async (_name, patch) => {
    const res = await post({ ...change, ...patch });
    expect(res.status).toBe(400);
    expect(logRows()).toHaveLength(0);
  });

  it('accepts a 32-character emoji and a score on the bounds', async () => {
    expect((await post({ ...change, emoji: 'a'.repeat(32), score: -1 })).status).toBe(200);
    expect((await post({ ...change, score: 1 })).status).toBe(200);
  });
});

describe('POST /api/ingest the engine confirm step', () => {
  // The exact body intel-engine's _send_step posts for VISITOR_REACTION_CONFIRMED. The
  // sessionId is confirm_session_id("0123456789abcdef") (a uuid5 of the visitor hash).
  const step = {
    type: 'ai_trajectory',
    trajectory_id: 'brain_abc',
    step_index: 100,
    state: { visitor_hash: '0123456789abcdef', meaning: 'It cleared it up', tone: 'positive' },
    observation: '{"visitor_hash": "0123456789abcdef"}',
    action: 'VISITOR_REACTION_CONFIRMED',
    reward: 0.0,
    sessionId: 'c20c6307-530d-57f8-899c-cb9c043ee4f0',
    metadata: { agent_version: '1.0.0', env: 'Intel-Brain-Logic', raw_observation: 36 },
  };
  const trajectoryRows = () =>
    insert.mock.calls.filter(([arg]) => arg.table === 'analytics.ai_trajectories');

  it('is accepted with a UUID session id', async () => {
    expect((await post(step)).status).toBe(200);
    expect(trajectoryRows()).toHaveLength(1);
  });

  it('was refused with the bare visitor hash as session id', async () => {
    expect((await post({ ...step, sessionId: '0123456789abcdef' })).status).toBe(400);
    expect(trajectoryRows()).toHaveLength(0);
  });
});
