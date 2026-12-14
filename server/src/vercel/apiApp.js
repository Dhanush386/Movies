import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { PRICING_PLANS } from '../../../shared/events.js';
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
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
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
        req.deviceContext,
        req.user.email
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

  app.get('/api/billing/plans', (_req, res) => {
    const liveConfig = getConfig();
    const provider =
      liveConfig.razorpayKeyId && liveConfig.razorpayKeySecret
        ? 'razorpay'
        : liveConfig.stripeSecretKey
        ? 'stripe'
        : 'none';
    res.status(200).json({
      ok: true,
      provider,
      razorpayKeyId: provider === 'razorpay' ? liveConfig.razorpayKeyId : undefined,
      plans: PRICING_PLANS,
    });
  });

  app.post('/api/billing/create-checkout', requireService, requireUserAuth, async (req, res, next) => {
    try {
      const liveConfig = getConfig();
      const plan = PRICING_PLANS.find((p) => p.id === req.body?.planId);
      if (!plan) {
        return res.status(400).json({ ok: false, error: 'Invalid pricing plan selected.' });
      }

      // Option A: Razorpay Order (UPI / Cards / Netbanking)
      if (liveConfig.razorpayKeyId && liveConfig.razorpayKeySecret) {
        const authBasic = Buffer.from(
          `${liveConfig.razorpayKeyId}:${liveConfig.razorpayKeySecret}`
        ).toString('base64');
        const rpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authBasic}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: plan.priceInr * 100,
            currency: 'INR',
            receipt: `cs_${req.user.id.slice(0, 8)}_${Date.now()}`,
            notes: {
              userId: req.user.id,
              planId: plan.id,
            },
          }),
        });
        const order = await rpRes.json().catch(() => ({}));
        if (!rpRes.ok || !order.id) {
          return res.status(502).json({
            ok: false,
            error: order?.error?.description || 'Could not initialize Razorpay order.',
          });
        }
        return res.status(200).json({
          ok: true,
          provider: 'razorpay',
          keyId: liveConfig.razorpayKeyId,
          orderId: order.id,
          amount: order.amount,
          currency: order.currency,
          plan,
        });
      }

      // Option B: Stripe Checkout Session
      if (liveConfig.stripeSecretKey) {
        const origin =
          req.headers.origin ||
          (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:5173');
        const params = new URLSearchParams({
          mode: 'payment',
          'line_items[0][price_data][currency]': 'usd',
          'line_items[0][price_data][unit_amount]': String(plan.priceUsdCents),
          'line_items[0][price_data][product_data][name]': `CineSync - ${plan.name}`,
          'line_items[0][price_data][product_data][description]': plan.description,
          'line_items[0][quantity]': '1',
          success_url: `${origin}/create?payment_status=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/create?payment_status=cancelled`,
          client_reference_id: req.user.id,
          'metadata[userId]': req.user.id,
          'metadata[planId]': plan.id,
        });
        const stRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${liveConfig.stripeSecretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        });
        const session = await stRes.json().catch(() => ({}));
        if (!stRes.ok || !session.url) {
          return res.status(502).json({
            ok: false,
            error: session?.error?.message || 'Could not initialize Stripe checkout.',
          });
        }
        return res.status(200).json({
          ok: true,
          provider: 'stripe',
          checkoutUrl: session.url,
          sessionId: session.id,
          plan,
        });
      }

      return res.status(503).json({
        ok: false,
        code: 'BILLING_NOT_CONFIGURED',
        error:
          'Payments are not configured yet. Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET (or STRIPE_SECRET_KEY) in Vercel Environment Variables.',
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/billing/verify-razorpay', requireService, requireUserAuth, async (req, res, next) => {
    try {
      const liveConfig = getConfig();
      if (!liveConfig.razorpayKeySecret) {
        return res.status(503).json({ ok: false, error: 'Razorpay is not configured.' });
      }
      const { orderId, paymentId, signature, planId } = req.body || {};
      if (
        typeof orderId !== 'string' ||
        typeof paymentId !== 'string' ||
        typeof signature !== 'string' ||
        typeof planId !== 'string'
      ) {
        return res.status(400).json({ ok: false, error: 'Missing payment verification fields.' });
      }

      const expectedSig = crypto
        .createHmac('sha256', liveConfig.razorpayKeySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expectedSig, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(400).json({ ok: false, error: 'Invalid payment signature.' });
      }

      const result = await req.roomService.grantPaidPlan(
        req.user.id,
        paymentId,
        'razorpay',
        planId,
        req.deviceContext
      );
      if (result.error) {
        return res.status(result.status || 400).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/billing/razorpay-webhook', requireService, async (req, res, next) => {
    try {
      const liveConfig = getConfig();
      if (!liveConfig.razorpayWebhookSecret) {
        return res.status(503).json({ error: 'Razorpay webhook secret not configured.' });
      }
      const sigHeader = req.headers['x-razorpay-signature'];
      if (typeof sigHeader !== 'string' || !req.rawBody) {
        return res.status(400).json({ error: 'Missing Razorpay signature.' });
      }

      const expected = crypto
        .createHmac('sha256', liveConfig.razorpayWebhookSecret)
        .update(req.rawBody)
        .digest('hex');

      const sigBuf = Buffer.from(sigHeader, 'utf8');
      const expBuf = Buffer.from(expected, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(400).json({ error: 'Invalid Razorpay webhook signature.' });
      }

      const event = req.body;
      if (event?.event === 'payment.captured' || event?.event === 'order.paid') {
        const paymentEntity = event?.payload?.payment?.entity;
        const notes = paymentEntity?.notes || event?.payload?.order?.entity?.notes || {};
        if (paymentEntity?.id && notes.userId && notes.planId) {
          await req.roomService.grantPaidPlan(
            notes.userId,
            paymentEntity.id,
            'razorpay',
            notes.planId
          );
        }
      }
      return res.status(200).json({ received: true });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/billing/verify-stripe-session', requireService, requireUserAuth, async (req, res, next) => {
    try {
      const liveConfig = getConfig();
      if (!liveConfig.stripeSecretKey) {
        return res.status(503).json({ ok: false, error: 'Stripe is not configured.' });
      }
      const { sessionId } = req.body || {};
      if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
        return res.status(400).json({ ok: false, error: 'Invalid Stripe session ID.' });
      }

      const stRes = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
        {
          headers: {
            Authorization: `Bearer ${liveConfig.stripeSecretKey}`,
          },
        }
      );
      const session = await stRes.json().catch(() => ({}));
      if (!stRes.ok || session.payment_status !== 'paid') {
        return res.status(400).json({ ok: false, error: 'Payment has not completed yet.' });
      }
      if (session.metadata?.userId !== req.user.id) {
        return res.status(403).json({ ok: false, error: 'Session does not belong to your account.' });
      }

      const result = await req.roomService.grantPaidPlan(
        req.user.id,
        session.id,
        'stripe',
        session.metadata?.planId,
        req.deviceContext
      );
      if (result.error) {
        return res.status(result.status || 400).json({ ok: false, error: result.error });
      }
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/billing/stripe-webhook', requireService, async (req, res, next) => {
    try {
      const liveConfig = getConfig();
      if (!liveConfig.stripeWebhookSecret) {
        return res.status(503).json({ error: 'Stripe webhook secret not configured.' });
      }
      const sigHeader = req.headers['stripe-signature'];
      if (typeof sigHeader !== 'string' || !req.rawBody) {
        return res.status(400).json({ error: 'Missing Stripe signature.' });
      }

      const parts = Object.fromEntries(
        sigHeader.split(',').map((p) => {
          const [k, v] = p.split('=');
          return [k, v];
        })
      );
      if (!parts.t || !parts.v1) {
        return res.status(400).json({ error: 'Malformed Stripe signature.' });
      }

      const expected = crypto
        .createHmac('sha256', liveConfig.stripeWebhookSecret)
        .update(`${parts.t}.${req.rawBody.toString('utf8')}`)
        .digest('hex');

      const sigBuf = Buffer.from(parts.v1, 'utf8');
      const expBuf = Buffer.from(expected, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
      }

      const event = req.body;
      if (event?.type === 'checkout.session.completed') {
        const session = event.data?.object;
        if (
          session?.payment_status === 'paid' &&
          session?.metadata?.userId &&
          session?.metadata?.planId
        ) {
          await req.roomService.grantPaidPlan(
            session.metadata.userId,
            session.id,
            'stripe',
            session.metadata.planId
          );
        }
      }
      return res.status(200).json({ received: true });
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
        userEmail: req.user.email,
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
          userEmail: req.user.email,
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
          userEmail: req.user.email,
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
