import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('refuses to start in production without either secret', () => {
    expect(() => loadConfig({})).toThrow(/WS_INTERNAL_SECRET/);
    expect(() => loadConfig({ WS_INTERNAL_SECRET: 'a' })).toThrow(/WS_TOKEN_SECRET/);
    expect(() => loadConfig({})).toThrow(ConfigError);
  });

  it('names every missing secret at once', () => {
    expect(() => loadConfig({})).toThrow(/WS_INTERNAL_SECRET.*WS_TOKEN_SECRET/);
  });

  it('allows no secrets in development', () => {
    const config = loadConfig({ WS_ENV: 'development' });
    expect(config.env).toBe('development');
    expect(config.internalSecret).toBe('');
    expect(config.tokenSecret).toBe('');
  });

  it('defaults to production and port 3001', () => {
    const config = loadConfig({ WS_INTERNAL_SECRET: 'a', WS_TOKEN_SECRET: 'b' });
    expect(config.env).toBe('production');
    expect(config.port).toBe(3001);
    expect(config.corsOrigins).toEqual(['http://localhost:3000']);
  });

  it('reads port and cors origins', () => {
    const config = loadConfig({
      WS_ENV: 'development',
      WS_PORT: '4100',
      PORT: '5000',
      WS_CORS_ORIGINS: 'https://a.test, https://b.test',
    });
    expect(config.port).toBe(4100);
    expect(config.corsOrigins).toEqual(['https://a.test', 'https://b.test']);
  });

  it('falls back to PORT when WS_PORT is unset', () => {
    expect(loadConfig({ WS_ENV: 'development', PORT: '5000' }).port).toBe(5000);
  });
});
