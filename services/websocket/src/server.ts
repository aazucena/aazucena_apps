import http from 'http';
import { Server } from 'socket.io';
import type { Config } from './config';

export type RealtimeServer = {
  httpServer: http.Server;
  io: Server;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
};

export function createRealtimeServer(config: Config): RealtimeServer {
  const httpServer = http.createServer((req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'UP',
          service: 'websocket',
          uptime_s: Math.floor(process.uptime()),
          clients: io.engine.clientsCount,
        }),
      );
      return;
    }

    if (req.url === '/emit' && req.method === 'POST') {
      if (config.internalSecret && req.headers['x-internal-secret'] !== config.internalSecret) {
        res.writeHead(401);
        res.end('Unauthorized');
        return;
      }

      let body = '';
      req.on('data', (chunk) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        try {
          io.emit('telemetry_signal', JSON.parse(body));
          res.writeHead(200);
          res.end('OK');
        } catch {
          res.writeHead(400);
          res.end('Invalid Payload');
        }
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigins, methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    console.log(`[WS] Dashboard connected: ${socket.id}`);
  });

  return {
    httpServer,
    io,
    listen(port = config.port) {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, '0.0.0.0', () => {
          httpServer.off('error', reject);
          const address = httpServer.address();
          resolve(typeof address === 'object' && address ? address.port : port);
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        // io.close() also closes the underlying http server.
        io.close(() => resolve());
      });
    },
  };
}
