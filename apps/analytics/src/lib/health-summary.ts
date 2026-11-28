import { canonicalServiceId } from './service-ids';

/** One row per reported service: the latest status in the window (ClickHouse `argMax`). */
export type HealthRow = { service: string; status: string; latency_ms: number; timestamp: string };

export type ServiceHealth = {
  status: string;
  latency: number;
  last_pulse: string | null;
  message?: string;
};

export type HealthSummary = {
  overall: 'OPERATIONAL' | 'DEGRADED' | 'MAINTENANCE';
  label: string;
  services: Record<string, ServiceHealth>;
};

const BRIDGE = 'intel-bridge';

/**
 * The public status: old names fold into canonical ids (a canonical-name row wins,
 * then the newest), and a
 * window with rows but no intel-bridge row shows the bridge as DOWN, because the
 * bridge reports every check every cycle, so its silence means it is down.
 */
export function summarizeHealth(rows: HealthRow[]): HealthSummary {
  // A row reported under the canonical id beats one under a legacy name (the old
  // websocket heartbeat, with its own latency rule); within each kind, newest wins.
  const latest = new Map<string, { row: HealthRow; canonical: boolean }>();
  for (const row of rows) {
    const id = canonicalServiceId(row.service);
    const canonical = row.service === id;
    const seen = latest.get(id);
    const wins =
      !seen ||
      (canonical && !seen.canonical) ||
      (canonical === seen.canonical && row.timestamp > seen.row.timestamp);
    if (wins) latest.set(id, { row, canonical });
  }

  if (latest.size === 0) {
    return { overall: 'MAINTENANCE', label: 'No Signal — Monitoring Gap', services: {} };
  }

  const services: Record<string, ServiceHealth> = {};
  for (const [id, { row }] of latest) {
    services[id] = { status: row.status, latency: row.latency_ms, last_pulse: row.timestamp };
  }
  if (!services[BRIDGE]) {
    services[BRIDGE] = {
      status: 'DOWN',
      latency: 0,
      last_pulse: null,
      message: 'no pulse in 15 minutes',
    };
  }

  const statuses = Object.values(services).map((s) => s.status);
  if (statuses.includes('DOWN')) return { overall: 'DEGRADED', label: 'Partial Outage', services };
  if (statuses.some((s) => s !== 'UP'))
    return { overall: 'DEGRADED', label: 'Degraded Performance', services };
  return { overall: 'OPERATIONAL', label: 'All Systems Functional', services };
}
