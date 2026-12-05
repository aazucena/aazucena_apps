import { describe, expect, it } from 'vitest';
import { summarizeHealth, type HealthRow } from '../health-summary';

const row = (service: string, status: string, timestamp: string, latency_ms = 5): HealthRow => ({
  service,
  status,
  latency_ms,
  timestamp,
});
const bridge = row('intel-bridge', 'UP', '2026-11-28 10:05:00');

describe('summarizeHealth', () => {
  it('merges legacy and canonical rows, newest wins', () => {
    const out = summarizeHealth([
      row('strapi-cms', 'DOWN', '2026-11-28 10:00:00'),
      row('cms', 'UP', '2026-11-28 10:05:00'),
      bridge,
    ]);
    expect(out.services.cms?.status).toBe('UP');
    expect(out.services).not.toHaveProperty('strapi-cms');
    expect(out.overall).toBe('OPERATIONAL');
  });

  it('prefers a canonical-name row over a newer legacy-name row', () => {
    // The old websocket heartbeat reports legacy names with a stricter latency
    // rule; while it runs, the canonical reporters decide.
    const out = summarizeHealth([
      row('cms', 'UP', '2026-11-28 10:00:00'),
      row('strapi', 'DEGRADED', '2026-11-28 10:04:00'),
      row('analytics-dashboard', 'DOWN', '2026-11-28 10:04:00'),
      row('analytics', 'UP', '2026-11-28 10:01:00'),
      bridge,
    ]);
    expect(out.services.cms?.status).toBe('UP');
    expect(out.services.analytics?.status).toBe('UP');
    expect(out.overall).toBe('OPERATIONAL');
  });

  it('uses a legacy-name row when no canonical row exists', () => {
    const out = summarizeHealth([row('redis-cache', 'DOWN', '2026-11-28 10:00:00'), bridge]);
    expect(out.services.redis?.status).toBe('DOWN');
  });

  it('shows a silent bridge as down', () => {
    const out = summarizeHealth([row('cms', 'UP', '2026-11-28 10:05:00')]);
    expect(out.services['intel-bridge']).toEqual({
      status: 'DOWN',
      latency: 0,
      last_pulse: null,
      message: 'no pulse in 15 minutes',
    });
    expect(out.overall).toBe('DEGRADED');
    expect(out.label).toBe('Partial Outage');
  });

  it('reports degraded-only as DEGRADED, not MAINTENANCE', () => {
    const out = summarizeHealth([row('clickhouse', 'DEGRADED', '2026-11-28 10:05:00'), bridge]);
    expect(out.overall).toBe('DEGRADED');
    expect(out.label).toBe('Degraded Performance');
  });

  it('is OPERATIONAL when every service including the bridge is UP', () => {
    const out = summarizeHealth([row('cms', 'UP', '2026-11-28 10:05:00'), bridge]);
    expect(out.overall).toBe('OPERATIONAL');
    expect(out.label).toBe('All Systems Functional');
    expect(out.services['intel-bridge']).toMatchObject({
      status: 'UP',
      latency: 5,
      last_pulse: '2026-11-28 10:05:00',
    });
  });

  it('is MAINTENANCE with no rows', () => {
    const out = summarizeHealth([]);
    expect(out.overall).toBe('MAINTENANCE');
    expect(out.label).toBe('No Signal — Monitoring Gap');
    expect(out.services).toEqual({});
  });
});
