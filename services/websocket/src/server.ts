import { timingSafeEqual } from 'crypto';
import http from 'http';
import { Server } from 'socket.io';
import { channelFor, ROOMS, type Room } from './channels';
import type { Config } from './config';
import { verifyToken } from './token';

/** Caps a handshake or message so an oversized token is never HMACed at length. */
const MAX_BUFFER_BYTES = 65_536;

/** Largest `/emit` body, counted as it streams. */
const MAX_EMIT_BYTES = 65_536;

/**
 * Constant-time check of `x-internal-secret`. A missing header or a length
 * mismatch fails. An empty configured secret (development only, loadConfig
 * refuses it in production) is the one open case.
 */
function secretMatches(header: string | string[] | undefined, config: Config): boolean {
  if (!config.internalSecret) return config.env === 'development';
  if (typeof header !== 'string') return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(config.internalSecret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** After this, `close()` drops whatever connections remain. */
const CLOSE_DEADLINE_MS = 8_000;

type SocketData = { rooms: Room[]; exp: number; expiryTimer?: NodeJS.Timeout };

const nowS = () => Math.floor(Date.now() / 1000);

export type RealtimeServer = {
  httpServer: http.Server;
  io: Server;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
};

export type RealtimeServerOptions = {
  /** Milliseconds `close()` waits before dropping remaining connections. */
  closeDeadlineMs?: number;
};

export function createRealtimeServer(
  config: Config,
  { closeDeadlineMs = CLOSE_DEADLINE_MS }: RealtimeServerOptions = {},
): RealtimeServer {
  const httpServer = http.createServer((req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'UP',
          service: 'websocket',
          uptime_s: Math.floor(process.uptime()),
          // Sockets past the token check; an unauthenticated transport doesn't count.
          clients: io.of('/').sockets.size,
        }),
      );
      return;
    }

    if (req.url === '/emit' && req.method === 'POST') {
      if (!secretMatches(req.headers['x-internal-secret'], config)) {
        res.writeHead(401);
        res.end('Unauthorized');
        return;
      }

      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      req.on('data', (chunk: Buffer) => {
        if (tooLarge) return;
        size += chunk.length;
        if (size > MAX_EMIT_BYTES) {
          tooLarge = true;
          chunks.length = 0;
          res.writeHead(413, { Connection: 'close' });
          res.end('Payload Too Large', () => req.destroy());
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (tooLarge) return;
        let body: unknown;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          res.writeHead(400);
          res.end('Invalid Payload');
          return;
        }
        const room =
          body !== null && typeof body === 'object' && !Array.isArray(body)
            ? channelFor((body as { type?: unknown }).type)
            : null;
        if (!room) {
          res.writeHead(400);
          res.end('Invalid Payload');
          return;
        }
        io.to(room).emit('telemetry_signal', body);
        res.writeHead(200);
        res.end('OK');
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

  let closing: Promise<void> | undefined;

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
      // One shutdown, however many callers.
      closing ??= new Promise<void>((resolve) => {
        // Tell every client first, so each sees 'io server disconnect' and
        // reconnects to the next instance instead of reading a dropped transport.
        io.disconnectSockets(true);
        // Keep-alive HTTP connections can hold the server open past the deadline.
        const force = setTimeout(() => httpServer.closeAllConnections(), closeDeadlineMs);
        // io.close() also closes the underlying http server.
        io.close(() => {
          clearTimeout(force);
          resolve();
        });
      });
      return closing;
    },
  };
}
