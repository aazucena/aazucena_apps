/**
 * Canonical service ids for health reporting. The list mirrors
 * `services/intel-bridge/service-ids.json` (a test keeps the two equal); the
 * analytics build can't import from `services/`, so it keeps its own copy.
 */
export const SERVICE_IDS = [
  'cms',
  'clickhouse',
  'redis',
  'intel-bridge',
  'intel-engine',
  'portfolio',
  'analytics',
  'websocket',
] as const;

export type ServiceId = (typeof SERVICE_IDS)[number];

/** Names reporters used before the canonical ids, mapped so old rows still group correctly. */
export const LEGACY_SERVICE_IDS: Record<string, ServiceId> = {
  strapi: 'cms',
  'strapi-cms': 'cms',
  'clickhouse-olap': 'clickhouse',
  'redis-cache': 'redis',
  'analytics-dashboard': 'analytics',
  'websocket-bridge': 'websocket',
  'portfolio-frontend': 'portfolio',
};

export const SERVICE_DISPLAY_NAMES: Record<ServiceId, string> = {
  cms: 'CMS',
  clickhouse: 'Analytics DB',
  redis: 'Cache',
  'intel-bridge': 'Health monitor',
  'intel-engine': 'AI engine',
  portfolio: 'Portfolio',
  analytics: 'Analytics',
  websocket: 'Realtime',
};

/** The canonical id for a reported name, or the name itself when it is unknown. */
export function canonicalServiceId(name: string): string {
  return LEGACY_SERVICE_IDS[name] ?? name;
}

export function serviceDisplayName(name: string): string {
  return SERVICE_DISPLAY_NAMES[canonicalServiceId(name) as ServiceId] ?? name;
}
