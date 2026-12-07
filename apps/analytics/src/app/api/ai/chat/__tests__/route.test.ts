import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { DEFAULT_CHAT_MODEL } from '@aazucena/constants';

const ctx = vi.hoisted(() => ({
  model: undefined as unknown,
  gateway: vi.fn(),
}));

vi.mock('@/lib/services/ai/gateway', () => ({
  gateway: (id: string) => {
    ctx.gateway(id);
    return ctx.model;
  },
}));

import { POST } from '../route';

const usage = {
  inputTokens: { total: 11, noCache: 11, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 22, text: 22, reasoning: undefined },
};

function fakeModel(text = 'hello from the fake model') {
  const model = new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: 'text-start', id: 't1' },
          { type: 'text-delta', id: 't1', delta: text },
          { type: 'text-end', id: 't1' },
          { type: 'finish', usage, finishReason: { unified: 'stop', raw: undefined } },
        ] as never[],
      }),
    }),
  });
  ctx.model = model;
  return model;
}

const messages = [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }];

const request = (body: unknown) =>
  new Request('http://analytics.test/api/ai/chat', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

async function drain(res: Response): Promise<string> {
  return await res.text();
}

describe('POST /api/ai/chat', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    ctx.gateway.mockClear();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('INTERNAL_INGEST_URL', '');
    vi.stubEnv('INGESTION_SECRET_KEY', '');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('answers 400 for a model outside the catalogue', async () => {
    const model = fakeModel();
    const res = await POST(request({ modelId: 'evil/model', messages }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Unknown model' });
    expect(ctx.gateway).not.toHaveBeenCalled();
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it('uses the default chat model when none is given', async () => {
    fakeModel();
    const res = await POST(request({ messages }));
    await drain(res);
    expect(ctx.gateway).toHaveBeenCalledWith(DEFAULT_CHAT_MODEL);
  });

  it('streams the answer as a UI message stream', async () => {
    fakeModel('streamed words');
    const res = await POST(request({ messages }));
    expect(res.status).toBe(200);
    const body = await drain(res);
    expect(body).toContain('"type":"text-delta"');
    expect(body).toContain('streamed words');
  });

  it('posts one ai_event with token counts after the answer', async () => {
    vi.stubEnv('INTERNAL_INGEST_URL', 'http://ingest.test/ingest');
    vi.stubEnv('INGESTION_SECRET_KEY', 'k');
    fakeModel();
    await drain(await POST(request({ messages })));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://ingest.test/ingest');
    expect(init.headers['x-secret-key']).toBe('k');
    const sent = JSON.parse(init.body);
    expect(sent).toMatchObject({
      type: 'ai_event',
      agent_name: 'AI_TERMINAL',
      model: DEFAULT_CHAT_MODEL,
      input_tokens: 11,
      output_tokens: 22,
      form_type: 'chat_interaction',
    });
    expect(sent.trace_id).toMatch(/^trace_[0-9a-f]{8}$/);
  });

  it('skips telemetry when the ingest URL is unset', async () => {
    fakeModel('still streams');
    const body = await drain(await POST(request({ messages })));
    expect(body).toContain('still streams');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a failing ingest call never breaks the answer', async () => {
    vi.stubEnv('INTERNAL_INGEST_URL', 'http://ingest.test/ingest');
    fetchMock.mockRejectedValue(new Error('ingest down'));
    fakeModel('answer survives');
    const body = await drain(await POST(request({ messages })));
    expect(body).toContain('answer survives');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    // let the .catch handler run; an unhandled rejection would fail the run
    await new Promise((r) => setTimeout(r, 10));
  });

  it('answers 500 without detail for a malformed body', async () => {
    const res = await POST(request('not json'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to process AI request' });
  });
});
