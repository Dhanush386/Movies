import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getConfig } from '../config/env.js';
import { apiRateLimiter } from '../middleware/rateLimiter.js';
import {
  isSupabaseConfigured,
  SupabaseRoomService,
} from '../services/supabaseRoomService.js';
import {
  validateChatMessage,
  validateDisplayName,
  validatePlaybackPayload,
  validateRoomCode,
  validateStreamStatePayload,
} from '../utils/validation.js';

export function createVercelApiApp({ roomService = null } = {}) {
  const app = express();
  const config = getConfig();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (config.clientOrigins.includes(origin) || config.allowAllLocalOrigins) {
          return callback(null, true);
        }
        // On Vercel, same-origin requests match VERCEL_URL / custom domain
        if (process.env.VERCEL_URL && origin === `https://${process.env.VERCEL_URL}`) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', apiRateLimiter);

  const getService = () => {
    if (roomService) return roomService;
    if (!isSupabaseConfigured()) return null;
    return new SupabaseRoomService();
  };

  function requireService(req, res, next) {
    const svc = getService();
    if (!svc) {
      return res.status(503).json({
        error:
          'Supabase environment variables (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY) are not configured on the server.',
      });
    }
    req.roomService = svc;
    return next();
  }

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'cinesync-vercel-api',
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/rooms/:code/status', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.params.code);
      if (!codeCheck.valid) {
        return res.status(400).json({
          exists: false,
          hasSpace: false,
          error: codeCheck.error,
        });
      }
      const status = await req.roomService.getPublicRoomStatus(codeCheck.value);
      if (!status.exists) {
        return res.status(404).json({
          exists: false,
          hasSpace: false,
          error: 'Room not found.',
        });
      }
      return res.status(200).json(status);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/create', requireService, async (req, res, next) => {
    try {
      const nameCheck = validateDisplayName(req.body?.displayName);
      if (!nameCheck.valid) {
        return res.status(400).json({ ok: false, error: nameCheck.error });
      }
      const result = await req.roomService.createRoom(nameCheck.value, {
        maxParticipants: req.body?.maxParticipants,
      });
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/join', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error, code: 'INVALID_CODE' });
      }
      const nameCheck = validateDisplayName(req.body?.displayName);
      if (!nameCheck.valid) {
        return res.status(400).json({ ok: false, error: nameCheck.error, code: 'VALIDATION_ERROR' });
      }
      const result = await req.roomService.joinRoom(
        codeCheck.value,
        nameCheck.value,
        req.body?.participantToken || null
      );
      if (result.error) {
        return res
          .status(result.status || 400)
          .json({ ok: false, error: result.error, code: result.code });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/rejoin', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error, code: 'INVALID_CODE' });
      }
      const result = await req.roomService.rejoinRoom(
        codeCheck.value,
        req.body?.participantToken
      );
      if (result.error) {
        return res
          .status(result.status || 400)
          .json({ ok: false, error: result.error, code: result.code });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/leave', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) return res.status(200).json({ ok: true });
      const result = await req.roomService.leaveRoom(
        codeCheck.value,
        req.body?.participantToken
      );
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/close', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const result = await req.roomService.closeRoom(
        codeCheck.value,
        req.body?.participantToken
      );
      if (result.error) {
        return res.status(result.status || 403).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/kick', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const result = await req.roomService.kickGuest(
        codeCheck.value,
        req.body?.participantToken,
        req.body?.targetParticipantId || null
      );
      if (result.error) {
        return res.status(result.status || 403).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/settings', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const result = await req.roomService.updateRoomSettings(
        codeCheck.value,
        req.body?.participantToken,
        req.body
      );
      if (result.error) {
        return res.status(result.status || 403).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/stream-state', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const validation = validateStreamStatePayload(req.body);
      if (!validation.valid) {
        return res.status(400).json({ ok: false, error: validation.error });
      }
      const result = await req.roomService.updateStreamState(
        codeCheck.value,
        req.body?.participantToken,
        validation.value
      );
      if (result.error) {
        return res.status(result.status || 401).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/playback', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const command = req.body?.command;
      if (!['play', 'pause', 'seek', 'rate'].includes(command)) {
        return res.status(400).json({ ok: false, error: 'Invalid playback command.' });
      }
      const validation = validatePlaybackPayload(req.body);
      if (!validation.valid) {
        return res.status(400).json({ ok: false, error: validation.error });
      }
      const result = await req.roomService.applyPlaybackCommand(
        codeCheck.value,
        req.body?.participantToken,
        command,
        validation.value
      );
      if (result.error) {
        return res.status(result.status || 403).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/playback/sync', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.query?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const result = await req.roomService.getPlaybackSync(
        codeCheck.value,
        req.query?.participantToken
      );
      if (result.error) {
        return res.status(result.status || 401).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/chat', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const validation = validateChatMessage(req.body?.text);
      if (!validation.valid) {
        return res.status(400).json({ ok: false, error: validation.error });
      }
      const result = await req.roomService.sendChatMessage(
        codeCheck.value,
        req.body?.participantToken,
        validation.value
      );
      if (result.error) {
        return res.status(result.status || 401).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/voice/state', requireService, async (req, res, next) => {
    try {
      const codeCheck = validateRoomCode(req.body?.roomCode);
      if (!codeCheck.valid) {
        return res.status(400).json({ ok: false, error: codeCheck.error });
      }
      const result = await req.roomService.updateVoiceState(
        codeCheck.value,
        req.body?.participantToken,
        {
          active: typeof req.body?.active === 'boolean' ? req.body.active : undefined,
          muted: typeof req.body?.muted === 'boolean' ? req.body.muted : undefined,
        }
      );
      if (result.error) {
        return res.status(result.status || 401).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    console.error('[CineSync API Error]', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
