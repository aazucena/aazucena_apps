import http from 'http';
import { Server } from 'socket.io';
import { ROOMS, type Room } from './channels';
import type { Config } from './config';
import { verifyToken } from './token';

/** Caps a handshake or message so an oversized token is never HMACed at length. */
const MAX_BUFFER_BYTES = 65_536;

type SocketData = { rooms: Room[]; exp: number; expiryTimer?: NodeJS.Timeout };

const nowS = () => Math.floor(Date.now() / 1000);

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
    maxHttpBufferSize: MAX_BUFFER_BYTES,
  });

  io.use((socket, next) => {
    // Never verify against an empty key: a token signed with '' would pass.
    if (!config.tokenSecret) return next(new Error('unauthorized'));
    try {
      const claims = verifyToken(socket.handshake.auth?.token, config.tokenSecret, nowS());
      const data = socket.data as SocketData;
      data.rooms = claims.rooms;
      data.exp = claims.exp;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const data = socket.data as SocketData;

    const scheduleExpiry = () => {
      clearTimeout(data.expiryTimer);
      data.expiryTimer = setTimeout(
        () => socket.disconnect(true),
        Math.max(0, data.exp * 1000 - Date.now()),
      );
    };
    scheduleExpiry();
    socket.on('disconnect', () => clearTimeout(data.expiryTimer));

    socket.on('subscribe', (payload: unknown, ack?: unknown) => {
      const requested = (payload as { rooms?: unknown } | null)?.rooms;
      const joined: Room[] = [];
      const rejected: string[] = [];
      if (Array.isArray(requested)) {
        for (const room of requested) {
          if (
            typeof room === 'string' &&
            (ROOMS as readonly string[]).includes(room) &&
            data.rooms.includes(room as Room)
          ) {
            socket.join(room);
            joined.push(room as Room);
          } else {
            rejected.push(typeof room === 'string' ? room : String(room));
          }
        }
      }
      if (typeof ack === 'function') ack({ joined, rejected });
    });

    socket.on('auth:refresh', (payload: unknown, ack?: unknown) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!config.tokenSecret) throw new Error('unauthorized');
        const claims = verifyToken(
          (payload as { token?: unknown } | null)?.token,
          config.tokenSecret,
          nowS(),
        );
        data.rooms = claims.rooms;
        data.exp = claims.exp;
        // Rooms the new token no longer allows are left immediately.
        for (const room of socket.rooms) {
          if (room !== socket.id && !data.rooms.includes(room as Room)) socket.leave(room);
        }
        scheduleExpiry();
        reply({ ok: true, exp: claims.exp });
      } catch (err) {
        reply({ ok: false, reason: (err as { reason?: string }).reason ?? 'unauthorized' });
      }
    });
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
