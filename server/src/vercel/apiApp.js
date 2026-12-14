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
  validateMaxParticipants,
  validatePlaybackPayload,
  validateRoomCode,
  validateRoomSettingsPayload,
  validateStreamStatePayload,
  validateVoiceStatePayload,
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

  function extractDeviceContext(req) {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwarded === 'string' && forwarded.length > 0
        ? forwarded.split(',')[0].trim()
        : req.ip || '';
    return {
      deviceId: req.headers['x-device-id'] || '',
      fingerprintHash: req.headers['x-device-fingerprint'] || '',
      deviceLabel: req.headers['x-device-label'] || '',
      ip: clientIp,
    };
  }

  async function requireUserAuth(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const verified = await req.roomService.verifyUserToken(token);
      if (verified.error) {
        return res
          .status(verified.status || 401)
          .json({ ok: false, error: verified.error, code: 'AUTH_REQUIRED' });
      }
      req.user = verified.user;
      req.deviceContext = extractDeviceContext(req);
      return next();
    } catch (err) {
      return next(err);
    }
  }

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'cinesync-vercel-api',
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/account/usage', requireService, requireUserAuth, async (req, res, next) => {
    try {
      const summary = await req.roomService.getMonthlyUsage(
        req.user.id,
        req.deviceContext
      );
      return res.status(200).json({
        ok: true,
        user: req.user,
        usage: req.roomService.formatUsagePublic(summary),
      });
    } catch (err) {
      return next(err);
    }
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

  app.post('/api/rooms/create', requireService, requireUserAuth, async (req, res, next) => {
    try {
      const nameCheck = validateDisplayName(req.body?.displayName);
      if (!nameCheck.valid) {
        return res.status(400).json({ ok: false, error: nameCheck.error });
      }
      const maxCheck = validateMaxParticipants(req.body?.maxParticipants);
      if (!maxCheck.valid) {
        return res.status(400).json({ ok: false, error: maxCheck.error });
      }
      const result = await req.roomService.createRoom(nameCheck.value, {
        maxParticipants: maxCheck.value,
        userId: req.user.id,
        deviceContext: req.deviceContext,
      });
      if (result.error) {
        return res
          .status(result.status || 403)
          .json({ ok: false, error: result.error, code: result.code, usage: result.usage });
      }
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/join', requireService, requireUserAuth, async (req, res, next) => {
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
        req.body?.participantToken || null,
        {
          userId: req.user.id,
          deviceContext: req.deviceContext,
        }
      );
      if (result.error) {
        return res
          .status(result.status || 400)
          .json({ ok: false, error: result.error, code: result.code, usage: result.usage });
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
      const settingsCheck = validateRoomSettingsPayload(req.body);
      if (!settingsCheck.valid) {
        return res.status(400).json({ ok: false, error: settingsCheck.error });
      }
      const result = await req.roomService.updateRoomSettings(
        codeCheck.value,
        req.body?.participantToken,
        settingsCheck.value
      );
      if (result.error) {
        return res.status(result.status || 403).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/rooms/stream-state', requireService, requireUserAuth, async (req, res, next) => {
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
        validation.value,
        {
          userId: req.user.id,
          deviceContext: req.deviceContext,
        }
      );
      if (result.error) {
        return res
          .status(result.status || 401)
          .json({ ok: false, error: result.error, code: result.code, usage: result.usage });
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
      const voiceCheck = validateVoiceStatePayload(req.body);
      if (!voiceCheck.valid) {
        return res.status(400).json({ ok: false, error: voiceCheck.error });
      }
      const result = await req.roomService.updateVoiceState(
        codeCheck.value,
        req.body?.participantToken,
        voiceCheck.value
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
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({ ok: false, error: 'Request payload is too large.' });
    }
    console.error('[CineSync API Error]', err);
    return res.status(500).json({ ok: false, error: 'Internal server error.' });
  });

  return app;
}
