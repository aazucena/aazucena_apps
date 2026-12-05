import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_STARTED_EVENT, announceSessionStarted } from '../realtime-events';

afterEach(() => vi.unstubAllGlobals());

describe('announceSessionStarted', () => {
  it('dispatches the session-started event on window', () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    announceSessionStarted();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect(dispatchEvent.mock.calls[0]![0].type).toBe(SESSION_STARTED_EVENT);
  });

  it('is a no-op without window', () => {
    expect(typeof window).toBe('undefined');
    expect(() => announceSessionStarted()).not.toThrow();
  });
});
