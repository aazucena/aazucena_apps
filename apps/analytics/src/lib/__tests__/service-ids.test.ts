import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LEGACY_SERVICE_IDS,
  SERVICE_DISPLAY_NAMES,
  SERVICE_IDS,
  canonicalServiceId,
} from '../service-ids';

describe('service ids', () => {
  it('matches the bridge list', () => {
    const bridge = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../../../services/intel-bridge/service-ids.json'),
        'utf8',
      ),
    );
    expect([...SERVICE_IDS]).toEqual(bridge);
  });

  it('maps every legacy name onto a canonical id', () => {
    for (const target of Object.values(LEGACY_SERVICE_IDS)) {
      expect(SERVICE_IDS).toContain(target);
    }
    expect(LEGACY_SERVICE_IDS).toMatchObject({
      strapi: 'cms',
      'strapi-cms': 'cms',
      'clickhouse-olap': 'clickhouse',
      'redis-cache': 'redis',
      'analytics-dashboard': 'analytics',
      'websocket-bridge': 'websocket',
      'portfolio-frontend': 'portfolio',
    });
  });

  it('has a display name for every canonical id', () => {
    expect(Object.keys(SERVICE_DISPLAY_NAMES).sort()).toEqual([...SERVICE_IDS].sort());
  });

  it('canonicalises old names and leaves unknown ones as they are', () => {
    expect(canonicalServiceId('strapi-cms')).toBe('cms');
    expect(canonicalServiceId('cms')).toBe('cms');
    expect(canonicalServiceId('mystery')).toBe('mystery');
  });
});
