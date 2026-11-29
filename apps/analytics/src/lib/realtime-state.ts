export type RealtimeState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export type RealtimeEvent =
  'connect' | 'disconnect' | 'reconnect_attempt' | 'unauthorized' | 'closed' | 'session_started';

/**
 * Connection state machine for the live feed. `offline` means "stopped on
 * purpose or not allowed" (no session, or logged out), so only a new `connect`
 * or `session_started` (a login) leaves it.
 */
export function nextState(state: RealtimeState, event: RealtimeEvent): RealtimeState {
  if (event === 'connect') return 'live';
  if (event === 'session_started') return state === 'offline' ? 'connecting' : state;
  if (event === 'unauthorized' || event === 'closed') return 'offline';
  if (state === 'offline') return 'offline';
  return 'reconnecting';
}
