import { ConfigError, loadConfig } from './config';
import { createRealtimeServer } from './server';
import { createShutdown } from './shutdown';

function fail(message: string): never {
  console.error(`[WS] ${message}`);
  process.exit(1);
}

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  // A ConfigError names variables, never their values.
  if (err instanceof ConfigError) fail(err.message);
  throw err;
}

const server = createRealtimeServer(config);

server.listen(config.port).then(
  (port) => {
    console.log(`[WS] listening on ${port} (${config.env})`);
  },
  (err: Error) => fail(`failed to listen: ${err.message}`),
);

const shutdown = createShutdown({ close: () => server.close(), exit: process.exit });
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// System Integrity Heartbeat Monitor
import './heartbeat';
