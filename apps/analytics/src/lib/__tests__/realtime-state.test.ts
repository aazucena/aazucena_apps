import { describe, expect, it } from 'vitest';
import { nextState } from '../realtime-state';

describe('nextState', () => {
  it('goes connecting → live on connect', () => {
    expect(nextState('connecting', 'connect')).toBe('live');
  });

  it('goes live → reconnecting on disconnect, and back to live on connect', () => {
    const down = nextState('live', 'disconnect');
    expect(down).toBe('reconnecting');
    expect(nextState(down, 'reconnect_attempt')).toBe('reconnecting');
    expect(nextState(down, 'connect')).toBe('live');
  });

  it('goes to offline on unauthorized and on closed', () => {
    for (const from of ['connecting', 'live', 'reconnecting'] as const) {
      expect(nextState(from, 'unauthorized')).toBe('offline');
      expect(nextState(from, 'closed')).toBe('offline');
    }
  });

  it('leaves offline only on a new connect', () => {
    for (const event of ['disconnect', 'reconnect_attempt', 'unauthorized', 'closed'] as const) {
      expect(nextState('offline', event)).toBe('offline');
    }
    expect(nextState('offline', 'connect')).toBe('live');
  });
});

describe('nextState on session_started', () => {
  it('goes offline → connecting and leaves the other states alone', () => {
    expect(nextState('offline', 'session_started')).toBe('connecting');
    for (const from of ['connecting', 'live', 'reconnecting'] as const) {
      expect(nextState(from, 'session_started')).toBe(from);
    }
  });
});
