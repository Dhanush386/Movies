import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { getConfig } from './config/env.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { RoomManager } from './services/roomManager.js';
import { createHealthController } from './controllers/healthController.js';
import { createRoomController } from './controllers/roomController.js';
import { attachSocketHandlers } from './sockets/index.js';

export function createCorsOriginChecker(config) {
  return (origin, callback) => {
    // Allow non-browser requests (health checks, curl, native tests)
    if (!origin) return callback(null, true);

    if (config.clientOrigins.includes(origin)) {
      return callback(null, true);
    }

    // In local dev without explicit CLIENT_URL, allow localhost / LAN origins for mobile device testing
    if (config.allowAllLocalOrigins) {
      return callback(null, true);
    }

    return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
  };
}

export function createApp({ roomManager = new RoomManager(), config = getConfig() } = {}) {
  const app = express();
  const originChecker = createCorsOriginChecker(config);

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: originChecker,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '64kb' }));

  const healthController = createHealthController(roomManager);
  const roomController = createRoomController(roomManager);

  app.use('/api', apiRateLimiter);
  app.get('/api/health', healthController.getHealth);
  app.get('/api/rooms/:code/status', roomController.getRoomStatus);

  app.use((err, _req, res, _next) => {
    if (err?.message?.includes('CORS')) {
      return res.status(403).json({ error: err.message });
    }
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, roomManager, config };
}

export function createServer(options = {}) {
  const { app, roomManager, config } = createApp(options);
  const httpServer = http.createServer(app);
  const originChecker = createCorsOriginChecker(config);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: originChecker,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 10000,
    maxHttpBufferSize: 1e6,
  });

  const cleanupSockets = attachSocketHandlers(io, roomManager);

  const close = () =>
    new Promise((resolve) => {
      cleanupSockets();
      roomManager.destroy();
      io.close(() => {
        httpServer.close(() => resolve());
      });
    });

  return { app, httpServer, io, roomManager, config, close };
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const { httpServer, config } = createServer();
  httpServer.listen(config.port, () => {
    console.log(`[CineSync Server] Listening on port ${config.port} (${config.nodeEnv})`);
  });
}
