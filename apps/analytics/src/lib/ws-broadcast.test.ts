import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException, insert } = vi.hoisted(() => ({
  captureException: vi.fn(),
  insert: vi.fn(),
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('./services', () => ({ ingestClickhouseClient: { insert } }));

import { reportBroadcastFailure } from './ws-broadcast';

beforeEach(() => vi.clearAllMocks());

describe('reportBroadcastFailure', () => {
  it('warns, reports to sentry with the ws-broadcast tag, and never writes a health row', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = new Error('connect ECONNREFUSED');

    reportBroadcastFailure(err);

    expect(warn).toHaveBeenCalledWith('[WS-Bridge] Emission failed: connect ECONNREFUSED');
    expect(captureException).toHaveBeenCalledWith(err, { tags: { area: 'ws-broadcast' } });
    expect(insert).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('copes with a non-Error rejection', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    reportBroadcastFailure('boom');
    expect(warn).toHaveBeenCalledWith('[WS-Bridge] Emission failed: boom');
    warn.mockRestore();
  });
});
