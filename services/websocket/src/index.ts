import { loadConfig } from './config';
import { createRealtimeServer } from './server';

const config = loadConfig(process.env);
const server = createRealtimeServer(config);

server.listen(config.port).then((port) => {
  console.log(`[WS] listening on ${port} (${config.env})`);
});

// System Integrity Heartbeat Monitor
import './heartbeat';
