export const ROOMS = ['visitors', 'health', 'ai', 'activity'] as const;

export type Room = (typeof ROOMS)[number];

export const CHANNEL_BY_TYPE: Record<string, Room> = {
  telemetry_event: 'visitors',
  system_integrity: 'health',
  ai_event: 'ai',
  ai_trajectory: 'ai',
  music_playback: 'activity',
  form_submission: 'activity',
  easter_egg_completion: 'activity',
};

export function channelFor(type: unknown): Room | null {
  if (typeof type !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(CHANNEL_BY_TYPE, type) ? CHANNEL_BY_TYPE[type] : null;
}
