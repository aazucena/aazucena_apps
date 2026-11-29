export type Config = {
  env: string;
  port: number;
  internalSecret: string;
  tokenSecret: string;
  corsOrigins: string[];
};

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const mode = env.WS_ENV || 'production';
  const internalSecret = env.WS_INTERNAL_SECRET || '';
  const tokenSecret = env.WS_TOKEN_SECRET || '';

  if (mode !== 'development') {
    const missing = [
      internalSecret ? null : 'WS_INTERNAL_SECRET',
      tokenSecret ? null : 'WS_TOKEN_SECRET',
    ].filter((name): name is string => name !== null);
    if (missing.length > 0) {
      throw new ConfigError(`Missing required environment variable: ${missing.join(', ')}`);
    }
  }

  const port = Number(env.WS_PORT || env.PORT || 3001);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new ConfigError('WS_PORT must be an integer between 0 and 65535');
  }

  const corsOrigins = (env.WS_CORS_ORIGINS || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return { env: mode, port, internalSecret, tokenSecret, corsOrigins };
}
