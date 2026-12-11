import fixture from './emojibase-en.json';

/** The `emojibaseUrl` stories pass to `EmojiPicker`; the fetch stub answers it from the fixture. */
export const FIXTURE_URL = '/__emojibase-fixture';
/** An `emojibaseUrl` whose requests never settle: the picker stays on its loading state. */
export const HANGING_URL = '/__emojibase-hanging';

/**
 * Stub `fetch` for Frimousse's data requests so a story never reaches a CDN. Use it
 * as `beforeEach: stubEmojiFetch`; the returned function restores the real `fetch`.
 */
export function stubEmojiFetch() {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(HANGING_URL)) {
      return new Promise<Response>(() => {});
    }
    if (url.startsWith(FIXTURE_URL)) {
      const body = url.endsWith('/messages.json') ? fixture.messages : fixture.data;
      return new Response(init?.method === 'HEAD' ? null : JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return real(input, init);
  }) as typeof fetch;
  return () => {
    globalThis.fetch = real;
  };
}
