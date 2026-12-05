import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureException, insert } = vi.hoisted(() => ({
  captureException: vi.fn(),
  insert: vi.fn(),
}));
vi.mock('@sentry/nextjs', () => ({ captureException }));
vi.mock('../services', () => ({ ingestClickhouseClient: { insert } }));

import { reportBroadcastFailure, reportBroadcastResponse } from '../ws-broadcast';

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

describe('reportBroadcastResponse', () => {
  it.each([400, 401, 413, 500])('reports a %i from /emit with its status', (status) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    reportBroadcastResponse(new Response('Unauthorized', { status }));
    expect(warn).toHaveBeenCalledWith(`[WS-Bridge] Emission failed: /emit answered ${status}`);
    expect(captureException).toHaveBeenCalledTimes(1);
    const [err, ctx] = captureException.mock.calls[0]!;
    expect((err as Error).message).toBe(`/emit answered ${status}`);
    expect(ctx).toEqual({ tags: { area: 'ws-broadcast' }, extra: { status } });
    expect(insert).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('stays quiet on a 200', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    reportBroadcastResponse(new Response('OK', { status: 200 }));
    expect(warn).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
