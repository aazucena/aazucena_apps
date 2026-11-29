import { describe, expect, it } from 'vitest';
import { ROOMS, channelFor } from '../src/channels';

describe('channelFor', () => {
  it('maps every ingest type to its room and rejects others', () => {
    expect(channelFor('telemetry_event')).toBe('visitors');
    expect(channelFor('system_integrity')).toBe('health');
    expect(channelFor('ai_event')).toBe('ai');
    expect(channelFor('ai_trajectory')).toBe('ai');
    expect(channelFor('music_playback')).toBe('activity');
    expect(channelFor('form_submission')).toBe('activity');
    expect(channelFor('easter_egg_completion')).toBe('activity');
    expect(channelFor('unknown')).toBeNull();
    expect(channelFor(42)).toBeNull();
    expect(channelFor('toString')).toBeNull();
  });

  it('lists the four rooms', () => {
    expect([...ROOMS]).toEqual(['visitors', 'health', 'ai', 'activity']);
  });
});
