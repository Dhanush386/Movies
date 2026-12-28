import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  PRICING_PLANS,
  QUOTA_LIMITS,
  ROOM_CONSTRAINTS,
  ROLES,
  STREAM_STATUS,
} from '../../../shared/events.js';
import { getConfig } from '../config/env.js';
import { resolveIceServersForParticipant } from '../config/iceServers.js';
import { generateSecureToken, generateUniqueRoomCode } from '../utils/roomCode.js';

let cachedSupabase = null;

export function isSupabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabaseAdmin() {
  if (!isSupabaseConfigured()) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
  }
  if (!cachedSupabase) {
    cachedSupabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      }
    );
  }
  return cachedSupabase;
}

/**
 * Sends a real-time broadcast event to a Supabase Realtime room channel over HTTPS
 * (no persistent WebSocket needed inside Vercel Serverless Functions).
 */
export async function broadcastRoomEvent(roomCode, event, payload) {
  let url = process.env.SUPABASE_URL || '';
  while (url.endsWith('/')) {
    url = url.slice(0, -1);
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;

  const headers = {
    'Content-Type': 'application/json',
    apikey: serviceKey,
  };
  if (!serviceKey.startsWith('sb_')) {
    headers.Authorization = `Bearer ${serviceKey}`;
  }

  const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      messages: [
        {
          topic: `room:${roomCode}`,
          event,
          payload,
          private: false,
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const safeBody = body.replaceAll(/[\r\n\x00-\x1f\x7f]/g, ' ').slice(0, 300);
    console.error('[Supabase Broadcast] Failed:', res.status, safeBody);
  }
}

function serializeParticipant(row) {
  return {
    id: row.id,
    role: row.role,
    displayName: row.display_name,
    online: row.online,
    streamStatus: row.stream_status,
    voiceActive: row.voice_active,
    voiceMuted: row.voice_muted,
    joinedAt: row.joined_at,
  };
}

export function getProjectedPlaybackFromRow(roomRow, now = Date.now()) {
  const pb = roomRow.playback || {};
  const settings = roomRow.settings || {};
  let currentTime = pb.currentTime || 0;
  if (pb.isPlaying) {
    const elapsedSec = Math.max(0, (now - (pb.updatedAt || now)) / 1000);
    currentTime = (pb.currentTime || 0) + elapsedSec * (pb.playbackRate || 1);
  }
  if (settings.movieDuration > 0) {
    currentTime = Math.min(currentTime, settings.movieDuration);
  }
  currentTime = Math.max(0, currentTime);

  return {
    isPlaying: Boolean(pb.isPlaying),
    currentTime,
    playbackRate: pb.playbackRate || 1,
    seq: pb.seq || 0,
    serverTimestamp: now,
    lastActorId: pb.lastActorId || null,
    lastActorName: pb.lastActorName || null,
    lastCommand: pb.lastCommand || 'init',
  };
}

export class SupabaseRoomService {
  constructor({ client = null, broadcaster = broadcastRoomEvent, authVerifier = null } = {}) {
    this.client = client;
    this.broadcaster = broadcaster;
    this.authVerifier = authVerifier;
  }

  get db() {
    return this.client || getSupabaseAdmin();
  }

  async verifyUserToken(accessToken) {
    if (!accessToken || typeof accessToken !== 'string') {
      return { error: 'Please sign in to continue.', status: 401 };
    }
    if (this.authVerifier) {
      return this.authVerifier(accessToken);
    }
    const { data, error } = await this.db.auth.getUser(accessToken);
    if (error || !data?.user) {
      return { error: 'Session expired or invalid. Please sign in again.', status: 401 };
    }
    return {
      user: {
        id: data.user.id,
        email: data.user.email || '',
      },
    };
  }

  getMonthWindow(now = new Date()) {
    const year = now.getUTCFullYear();
    const monthIdx = now.getUTCMonth();
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const nextReset = new Date(Date.UTC(year, monthIdx + 1, 1));
    return {
      monthKey,
      resetsAt: nextReset.toISOString(),
    };
  }

  buildDeviceKeys(deviceContext = {}) {
    const keys = [];
    const rawId = typeof deviceContext.deviceId === 'string' ? deviceContext.deviceId.trim() : '';
    const rawFp =
      typeof deviceContext.fingerprintHash === 'string'
        ? deviceContext.fingerprintHash.trim()
        : '';
    const rawIp = typeof deviceContext.ip === 'string' ? deviceContext.ip.trim() : '';

    if (rawId && /^[a-f0-9]{16,128}$/i.test(rawId)) {
      keys.push(`dev:${rawId.toLowerCase()}`);
    }
    if (rawFp && /^[a-f0-9]{16,128}$/i.test(rawFp)) {
      const netHash = crypto
        .createHash('sha256')
        .update(`${rawIp}:${rawFp.toLowerCase()}`)
        .digest('hex');
      keys.push(`net:${netHash}`);
    }
    return {
      keys,
      fingerprintHash: rawFp.slice(0, 128),
      deviceLabel:
        typeof deviceContext.deviceLabel === 'string'
          ? deviceContext.deviceLabel.slice(0, 64)
          : '',
    };
  }

  async getUserCredits(userId) {
    const { data, error } = await this.db
      .from('cinesync_user_credits')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;

    const extraCredits = Math.max(0, data?.extra_credits || 0);
    const unlimitedUntil = data?.unlimited_until || null;
    const isUnlimited = Boolean(
      unlimitedUntil && new Date(unlimitedUntil).getTime() > Date.now()
    );

    return {
      extraCredits,
      unlimitedUntil,
      isUnlimited,
      row: data || null,
    };
  }

  isAdminUnlimitedEmail(userEmail) {
    if (!userEmail || typeof userEmail !== 'string') return false;
    const { unlimitedEmails } = getConfig();
    return unlimitedEmails.includes(userEmail.trim().toLowerCase());
  }

  async getMonthlyUsage(userId, deviceContext = {}, userEmail = '') {
    const { monthKey, resetsAt } = this.getMonthWindow();
    const limit = QUOTA_LIMITS.FREE_MOVIES_PER_MONTH;
    const adminUnlimited = this.isAdminUnlimitedEmail(userEmail);

    const [{ data: userRow, error: uErr }, credits] = await Promise.all([
      this.db
        .from('cinesync_monthly_usage')
        .select('*')
        .eq('user_id', userId)
        .eq('month_key', monthKey)
        .maybeSingle(),
      this.getUserCredits(userId),
    ]);
    if (uErr) throw uErr;

    const { keys: deviceKeys } = this.buildDeviceKeys(deviceContext);
    let deviceRows = [];
    if (deviceKeys.length > 0) {
      const results = await Promise.all(
        deviceKeys.map((k) =>
          this.db
            .from('cinesync_device_usage')
            .select('*')
            .eq('device_key', k)
            .eq('month_key', monthKey)
            .maybeSingle()
        )
      );
      deviceRows = results.map((r) => r.data).filter(Boolean);
    }

    const userUsed = userRow?.movies_used || 0;
    const deviceUsed = deviceRows.reduce(
      (max, row) => Math.max(max, row?.movies_used || 0),
      0
    );
    const moviesUsed = Math.max(userUsed, deviceUsed);
    const freeRemaining = Math.max(0, limit - moviesUsed);
    const effectiveUnlimited = adminUnlimited || credits.isUnlimited;
    const moviesRemaining = effectiveUnlimited
      ? 999
      : freeRemaining + credits.extraCredits;

    return {
      monthKey,
      limit,
      moviesUsed,
      freeRemaining,
      extraCredits: credits.extraCredits,
      unlimitedUntil: credits.unlimitedUntil,
      isUnlimited: effectiveUnlimited,
      moviesRemaining,
      userUsed,
      deviceUsed,
      resetsAt,
      userRow,
      deviceRows,
      creditsRow: credits.row,
    };
  }

  async assertQuotaAvailable(userId, deviceContext = {}, watchKey = null, userEmail = '') {
    const summary = await this.getMonthlyUsage(userId, deviceContext, userEmail);
    const { userRow, deviceRows, limit, moviesUsed, extraCredits, isUnlimited } = summary;

    if (watchKey) {
      const userWatched = Array.isArray(userRow?.watched_keys)
        ? userRow.watched_keys
        : [];
      const deviceWatched = deviceRows.some(
        (r) => Array.isArray(r.watched_keys) && r.watched_keys.includes(watchKey)
      );
      if (userWatched.includes(watchKey) || deviceWatched) {
        return { ok: true, alreadyCounted: true, usage: this.formatUsagePublic(summary) };
      }
    }

    if (isUnlimited) {
      return { ok: true, useType: 'unlimited', usage: this.formatUsagePublic(summary), summary };
    }

    if (moviesUsed < limit) {
      return { ok: true, useType: 'free', usage: this.formatUsagePublic(summary), summary };
    }

    if (extraCredits > 0) {
      return { ok: true, useType: 'paid_credit', usage: this.formatUsagePublic(summary), summary };
    }

    const byDevice = summary.deviceUsed >= limit && summary.userUsed < limit;
    return {
      ok: false,
      status: 403,
      code: byDevice ? 'DEVICE_QUOTA_EXCEEDED' : 'QUOTA_EXCEEDED',
      error: byDevice
        ? `This device has used all ${limit} free movies this month across accounts. Purchase extra movie passes to continue watching.`
        : `You have used all ${limit} free movies this month. Purchase extra movie passes to continue watching.`,
      usage: this.formatUsagePublic(summary),
    };
  }

  formatUsagePublic(summary) {
    return {
      monthKey: summary.monthKey,
      limit: summary.limit,
      moviesUsed: summary.moviesUsed,
      freeRemaining: summary.freeRemaining,
      extraCredits: summary.extraCredits,
      unlimitedUntil: summary.unlimitedUntil,
      isUnlimited: summary.isUnlimited,
      moviesRemaining: summary.moviesRemaining,
      resetsAt: summary.resetsAt,
    };
  }

  async upsertMonthlyUsage(userId, monthKey, userRow, { moviesUsed, watchedKeys, nowIso }) {
    if (userRow) {
      const payload = { watched_keys: watchedKeys, updated_at: nowIso };
      if (moviesUsed !== undefined) payload.movies_used = moviesUsed;
      const { error } = await this.db
        .from('cinesync_monthly_usage')
        .update(payload)
        .eq('user_id', userId)
        .eq('month_key', monthKey);
      if (error) throw error;
      return;
    }

    const { error } = await this.db.from('cinesync_monthly_usage').insert({
      user_id: userId,
      month_key: monthKey,
      movies_used: moviesUsed ?? 0,
      watched_keys: watchedKeys,
      updated_at: nowIso,
    });
    if (error) throw error;
  }

  async upsertDeviceUsageRows(deviceRows, deviceContext, { userId, monthKey, watchKey, nowIso }) {
    const { keys: deviceKeys, fingerprintHash, deviceLabel } =
      this.buildDeviceKeys(deviceContext);
    for (const devKey of deviceKeys) {
      const existing = deviceRows.find((r) => r.device_key === devKey);
      const nextDevKeys = Array.isArray(existing?.watched_keys)
        ? [...existing.watched_keys, watchKey]
        : [watchKey];
      const existingUsers = Array.isArray(existing?.linked_user_ids)
        ? existing.linked_user_ids
        : [];
      const nextUsers = existingUsers.includes(userId)
        ? existingUsers
        : [...existingUsers, userId];
      const nextDevUsed = (existing?.movies_used || 0) + 1;

      if (existing) {
        const { error } = await this.db
          .from('cinesync_device_usage')
          .update({
            movies_used: nextDevUsed,
            watched_keys: nextDevKeys,
            linked_user_ids: nextUsers,
            device_label: deviceLabel || existing.device_label || '',
            fingerprint_hash: fingerprintHash || existing.fingerprint_hash || '',
            updated_at: nowIso,
          })
          .eq('device_key', devKey)
          .eq('month_key', monthKey);
        if (error) throw error;
      } else {
        const { error } = await this.db.from('cinesync_device_usage').insert({
          device_key: devKey,
          month_key: monthKey,
          movies_used: nextDevUsed,
          watched_keys: nextDevKeys,
          linked_user_ids: nextUsers,
          device_label: deviceLabel,
          fingerprint_hash: fingerprintHash,
          updated_at: nowIso,
        });
        if (error) throw error;
      }
    }
  }

  async consumeMovieQuota(userId, watchKey, deviceContext = {}, userEmail = '') {
    const check = await this.assertQuotaAvailable(
      userId,
      deviceContext,
      watchKey,
      userEmail
    );
    if (!check.ok) return check;
    if (check.alreadyCounted) {
      return { ok: true, usage: check.usage };
    }

    const { summary, useType } = check;
    const { monthKey, userRow, deviceRows, creditsRow } = summary;
    const nowIso = new Date().toISOString();

    const nextUserKeys = Array.isArray(userRow?.watched_keys)
      ? [...userRow.watched_keys, watchKey]
      : [watchKey];

    // Paid credit or Unlimited Pass: record watchKey in user history & deduct 1 paid credit if applicable
    if (useType === 'paid_credit' || useType === 'unlimited') {
      if (useType === 'paid_credit') {
        const nextCredits = Math.max(0, (creditsRow?.extra_credits || 0) - 1);
        const { error: cErr } = await this.db
          .from('cinesync_user_credits')
          .update({ extra_credits: nextCredits, updated_at: nowIso })
          .eq('user_id', userId);
        if (cErr) throw cErr;
      }

      await this.upsertMonthlyUsage(userId, monthKey, userRow, {
        watchedKeys: nextUserKeys,
        nowIso,
      });

      const updatedSummary = await this.getMonthlyUsage(userId, deviceContext, userEmail);
      return { ok: true, usage: this.formatUsagePublic(updatedSummary) };
    }

    const nextUserUsed = (userRow?.movies_used || 0) + 1;
    await this.upsertMonthlyUsage(userId, monthKey, userRow, {
      moviesUsed: nextUserUsed,
      watchedKeys: nextUserKeys,
      nowIso,
    });
    await this.upsertDeviceUsageRows(deviceRows, deviceContext, {
      userId,
      monthKey,
      watchKey,
      nowIso,
    });

    const updatedSummary = await this.getMonthlyUsage(userId, deviceContext);
    return { ok: true, usage: this.formatUsagePublic(updatedSummary) };
  }

  async grantPaidPlan(userId, paymentId, provider, planId, deviceContext = {}) {
    const plan = PRICING_PLANS.find((p) => p.id === planId);
    if (!plan) {
      return { error: 'Unknown pricing plan.', status: 400 };
    }

    // Idempotency guard so a payment can never be credited twice
    const { data: existingPayment, error: pCheckErr } = await this.db
      .from('cinesync_payments')
      .select('*')
      .eq('payment_id', paymentId)
      .maybeSingle();
    if (pCheckErr) throw pCheckErr;

    if (existingPayment) {
      const summary = await this.getMonthlyUsage(userId, deviceContext);
      return {
        ok: true,
        duplicate: true,
        usage: this.formatUsagePublic(summary),
      };
    }

    const nowIso = new Date().toISOString();
    const { error: insPayErr } = await this.db.from('cinesync_payments').insert({
      payment_id: paymentId,
      user_id: userId,
      provider,
      plan_id: plan.id,
      credits_added: plan.credits,
      days_added: plan.days,
      status: 'paid',
      created_at: nowIso,
    });
    if (insPayErr) throw insPayErr;

    const currentCredits = await this.getUserCredits(userId);
    const nextExtraCredits = currentCredits.extraCredits + plan.credits;
    let nextUnlimitedUntil = currentCredits.unlimitedUntil;

    if (plan.days > 0) {
      const baseMs =
        currentCredits.unlimitedUntil &&
        new Date(currentCredits.unlimitedUntil).getTime() > Date.now()
          ? new Date(currentCredits.unlimitedUntil).getTime()
          : Date.now();
      nextUnlimitedUntil = new Date(baseMs + plan.days * 86400 * 1000).toISOString();
    }

    if (currentCredits.row) {
      const { error: updErr } = await this.db
        .from('cinesync_user_credits')
        .update({
          extra_credits: nextExtraCredits,
          unlimited_until: nextUnlimitedUntil,
          updated_at: nowIso,
        })
        .eq('user_id', userId);
      if (updErr) throw updErr;
    } else {
      const { error: insErr } = await this.db.from('cinesync_user_credits').insert({
        user_id: userId,
        extra_credits: nextExtraCredits,
        unlimited_until: nextUnlimitedUntil,
        updated_at: nowIso,
      });
      if (insErr) throw insErr;
    }

    const summary = await this.getMonthlyUsage(userId, deviceContext);
    return {
      ok: true,
      plan,
      usage: this.formatUsagePublic(summary),
    };
  }

  async getFullRoom(code) {
    const { data: roomRow, error: roomErr } = await this.db
      .from('cinesync_rooms')
      .select('*')
      .eq('code', code)
      .maybeSingle();

    if (roomErr) throw roomErr;
    if (!roomRow) return null;

    const [{ data: participants, error: pErr }, { data: messages, error: mErr }] =
      await Promise.all([
        this.db
          .from('cinesync_participants')
          .select('*')
          .eq('room_code', code)
          .order('joined_at', { ascending: true }),
        this.db
          .from('cinesync_messages')
          .select('*')
          .eq('room_code', code)
          .order('timestamp', { ascending: true })
          .limit(ROOM_CONSTRAINTS.MAX_CHAT_HISTORY),
      ]);

    if (pErr) throw pErr;
    if (mErr) throw mErr;

    return {
      roomRow,
      participants: participants || [],
      messages: messages || [],
    };
  }

  serializeRoomBundle({ roomRow, participants, messages }) {
    return {
      code: roomRow.code,
      createdAt: new Date(roomRow.created_at).getTime(),
      hostId: roomRow.host_id,
      participants: participants.map(serializeParticipant),
      settings: { ...roomRow.settings },
      playback: getProjectedPlaybackFromRow(roomRow),
      chatHistory: messages.map((m) => ({
        id: m.id,
        senderId: m.sender_id,
        senderName: m.sender_name,
        senderRole: m.sender_role,
        text: m.text,
        timestamp: m.timestamp,
      })),
    };
  }

  async getPublicRoomStatus(code) {
    const bundle = await this.getFullRoom(code);
    if (!bundle) {
      return { exists: false, hasSpace: false };
    }
    const host = bundle.participants.find((p) => p.role === ROLES.HOST);
    const maxParticipants =
      bundle.roomRow.settings?.maxParticipants ||
      ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;
    return {
      exists: true,
      hasSpace: bundle.participants.length < maxParticipants,
      participantCount: bundle.participants.length,
      maxParticipants,
      hostOnline: Boolean(host?.online),
      hostName: host?.display_name || 'Host',
      movieTitle: bundle.roomRow.settings?.movieTitle || '',
    };
  }

  async createRoom(displayName, options = {}) {
    if (options.userId) {
      const check = await this.assertQuotaAvailable(
        options.userId,
        options.deviceContext,
        null,
        options.userEmail
      );
      if (!check.ok) {
        return {
          error: check.error,
          code: check.code,
          status: check.status,
          usage: check.usage,
        };
      }
    }

    const { data: existingCodes } = await this.db
      .from('cinesync_rooms')
      .select('code');
    const codeSet = new Set((existingCodes || []).map((r) => r.code));
    const code = generateUniqueRoomCode(codeSet);

    const requestedMax = Number.parseInt(options.maxParticipants, 10);
    const maxParticipants = Number.isFinite(requestedMax)
      ? Math.min(
          Math.max(requestedMax, ROOM_CONSTRAINTS.MIN_PARTICIPANTS),
          ROOM_CONSTRAINTS.MAX_PARTICIPANTS
        )
      : ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;

    const hostId = crypto.randomUUID();
    const token = generateSecureToken();
    const now = Date.now();

    const roomInsert = {
      code,
      host_id: hostId,
      settings: {
        maxParticipants,
        guestCanControlPlayback: true,
        movieTitle: '',
        movieDuration: 0,
        movieReady: false,
      },
      playback: {
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1,
        seq: 0,
        updatedAt: now,
        lastActorId: hostId,
        lastActorName: displayName,
        lastCommand: 'init',
        recentCommandIds: [],
      },
    };

    const participantInsert = {
      id: hostId,
      room_code: code,
      token,
      role: ROLES.HOST,
      display_name: displayName,
      online: true,
      stream_status: STREAM_STATUS.IDLE,
      voice_active: false,
      voice_muted: false,
      joined_at: now,
    };

    const { error: rErr } = await this.db.from('cinesync_rooms').insert(roomInsert);
    if (rErr) throw rErr;

    const { error: pErr } = await this.db
      .from('cinesync_participants')
      .insert(participantInsert);
    if (pErr) throw pErr;

    const bundle = await this.getFullRoom(code);
    return {
      ok: true,
      room: this.serializeRoomBundle(bundle),
      participant: serializeParticipant(participantInsert),
      participantToken: token,
      iceServers: await resolveIceServersForParticipant(code, hostId),
    };
  }

  async joinRoom(code, displayName, existingToken = null, options = {}) {
    const bundle = await this.getFullRoom(code);
    if (!bundle) {
      return {
        error: 'Room not found. Double-check the 6-character code.',
        code: 'ROOM_NOT_FOUND',
        status: 404,
      };
    }

    if (existingToken) {
      const matched = bundle.participants.find((p) => p.token === existingToken);
      if (matched) {
        return this.reclaimParticipant(bundle, matched, displayName);
      }
    }

    const normalizedName = displayName.trim().toLowerCase();
    const duplicateName = bundle.participants.some(
      (p) => p.display_name.trim().toLowerCase() === normalizedName
    );
    if (duplicateName) {
      return {
        error: `Display name "${displayName}" is already in use in this room. Please choose another name.`,
        code: 'DUPLICATE_NAME',
        status: 409,
      };
    }

    const maxParticipants =
      bundle.roomRow.settings?.maxParticipants ||
      ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;
    if (bundle.participants.length >= maxParticipants) {
      const hasOfflineGuest = bundle.participants.some((p) => p.role === ROLES.GUEST && !p.online);
      if (hasOfflineGuest) {
        return {
          error:
            'A guest is temporarily reconnecting. Please wait or ask the host to remove the previous session.',
          code: 'GUEST_RECONNECTING',
          status: 409,
        };
      }
      return {
        error: `This watch room is full (${maxParticipants}/${maxParticipants} participants).`,
        code: 'ROOM_FULL',
        status: 409,
      };
    }

    let usage = null;
    if (options.userId) {
      const quotaResult = await this.consumeMovieQuota(
        options.userId,
        `room:${code}`,
        options.deviceContext,
        options.userEmail
      );
      if (!quotaResult.ok) {
        return {
          error: quotaResult.error,
          code: quotaResult.code,
          status: quotaResult.status,
          usage: quotaResult.usage,
        };
      }
      usage = quotaResult.usage;
    }

    const guestId = crypto.randomUUID();
    const token = generateSecureToken();
    const now = Date.now();
    const initialStreamStatus = bundle.roomRow.settings?.movieReady
      ? STREAM_STATUS.CONNECTING
      : STREAM_STATUS.WAITING_FOR_HOST;

    const guestRow = {
      id: guestId,
      room_code: code,
      token,
      role: ROLES.GUEST,
      display_name: displayName,
      online: true,
      stream_status: initialStreamStatus,
      voice_active: false,
      voice_muted: false,
      joined_at: now,
    };

    const { error } = await this.db.from('cinesync_participants').insert(guestRow);
    if (error) throw error;

    const updated = await this.getFullRoom(code);
    const serializedRoom = this.serializeRoomBundle(updated);
    const serializedGuest = serializeParticipant(guestRow);

    await this.broadcaster(code, 'room:participant-joined', {
      participant: serializedGuest,
      participants: serializedRoom.participants,
    });

    return {
      ok: true,
      rejoined: false,
      room: serializedRoom,
      participant: serializedGuest,
      participantToken: token,
      iceServers: await resolveIceServersForParticipant(code, guestId),
      usage,
    };
  }

  async reclaimParticipant(bundle, participantRow, updatedName = null) {
    const code = bundle.roomRow.code;
    const updates = {
      online: true,
      disconnected_at: null,
    };
    if (updatedName) {
      updates.display_name = updatedName;
    }

    const { error } = await this.db
      .from('cinesync_participants')
      .update(updates)
      .eq('id', participantRow.id);
    if (error) throw error;

    const updated = await this.getFullRoom(code);
    const serializedRoom = this.serializeRoomBundle(updated);
    const updatedParticipant = serializedRoom.participants.find(
      (p) => p.id === participantRow.id
    );

    await this.broadcaster(code, 'room:participant-updated', {
      participant: updatedParticipant,
      participants: serializedRoom.participants,
    });

    return {
      ok: true,
      rejoined: true,
      room: serializedRoom,
      participant: updatedParticipant,
      participantToken: participantRow.token,
      iceServers: await resolveIceServersForParticipant(code, participantRow.id),
    };
  }

  async rejoinRoom(code, participantToken) {
    const bundle = await this.getFullRoom(code);
    if (!bundle) {
      return {
        error: 'This watch room has closed or expired.',
        code: 'ROOM_NOT_FOUND',
        status: 404,
      };
    }
    const matched = bundle.participants.find((p) => p.token === participantToken);
    if (!matched) {
      return {
        error: 'Your session is no longer valid for this room.',
        code: 'UNAUTHORIZED',
        status: 401,
      };
    }
    return this.reclaimParticipant(bundle, matched);
  }

  async authorizeParticipant(code, participantToken) {
    if (!code || !participantToken) {
      return { error: 'Missing room credentials.', status: 401 };
    }
    const bundle = await this.getFullRoom(code);
    if (!bundle) {
      return { error: 'Room not found.', status: 404 };
    }
    const participant = bundle.participants.find((p) => p.token === participantToken);
    if (!participant) {
      return { error: 'Unauthorized room session.', status: 401 };
    }
    return { bundle, participant };
  }

  async applyHostRoomSettings(code, roomSettings, updates) {
    const nextSettings = { ...roomSettings };
    if (updates.movieTitle !== undefined) nextSettings.movieTitle = updates.movieTitle;
    if (updates.movieDuration !== undefined) nextSettings.movieDuration = updates.movieDuration;
    if (updates.movieReady !== undefined) nextSettings.movieReady = updates.movieReady;

    const { error } = await this.db
      .from('cinesync_rooms')
      .update({ settings: nextSettings, updated_at: new Date().toISOString() })
      .eq('code', code);
    if (error) throw error;
  }

  async updateStreamState(code, participantToken, updates, options = {}) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;

    const { bundle, participant } = auth;

    let usage = null;
    if (
      participant.role === ROLES.HOST &&
      updates.movieReady === true &&
      options.userId
    ) {
      const movieTag = updates.movieTitle || bundle.roomRow.settings?.movieTitle || 'movie';
      const quotaResult = await this.consumeMovieQuota(
        options.userId,
        `host:${code}:${movieTag}`,
        options.deviceContext,
        options.userEmail
      );
      if (!quotaResult.ok) {
        return {
          error: quotaResult.error,
          code: quotaResult.code,
          status: quotaResult.status,
          usage: quotaResult.usage,
        };
      }
      usage = quotaResult.usage;
    }

    if (updates.status !== undefined) {
      const { error } = await this.db
        .from('cinesync_participants')
        .update({ stream_status: updates.status })
        .eq('id', participant.id);
      if (error) throw error;
    }

    if (participant.role === ROLES.HOST) {
      await this.applyHostRoomSettings(code, bundle.roomRow.settings, updates);
    }

    const refreshed = await this.getFullRoom(code);
    const serializedRoom = this.serializeRoomBundle(refreshed);
    const updatedParticipant = serializedRoom.participants.find(
      (p) => p.id === participant.id
    );

    await this.broadcaster(code, 'room:participant-updated', {
      participant: updatedParticipant,
      settings: serializedRoom.settings,
    });

    return { ok: true, usage };
  }

  async updateRoomSettings(code, participantToken, settingsUpdate) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    const { bundle, participant } = auth;

    if (participant.role !== ROLES.HOST) {
      return { error: 'Only the host can modify room settings.', status: 403 };
    }

    const nextSettings = { ...bundle.roomRow.settings };
    if (typeof settingsUpdate?.guestCanControlPlayback === 'boolean') {
      nextSettings.guestCanControlPlayback = settingsUpdate.guestCanControlPlayback;
    }

    const { error } = await this.db
      .from('cinesync_rooms')
      .update({ settings: nextSettings, updated_at: new Date().toISOString() })
      .eq('code', code);
    if (error) throw error;

    await this.broadcaster(code, 'room:settings-updated', {
      settings: nextSettings,
    });

    return { ok: true, settings: nextSettings };
  }

  async applyPlaybackCommand(code, participantToken, command, payload) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    const { bundle, participant } = auth;

    if (
      participant.role !== ROLES.HOST &&
      !bundle.roomRow.settings?.guestCanControlPlayback
    ) {
      return { error: 'Host has restricted playback controls.', status: 403 };
    }

    const pb = { ...bundle.roomRow.playback };
    const recentCommandIds = Array.isArray(pb.recentCommandIds)
      ? [...pb.recentCommandIds]
      : [];

    if (payload.commandId && recentCommandIds.includes(payload.commandId)) {
      return {
        ok: true,
        duplicate: true,
        playback: getProjectedPlaybackFromRow(bundle.roomRow),
      };
    }

    const now = Date.now();
    const duration = bundle.roomRow.settings?.movieDuration || 0;
    const clampedTime =
      duration > 0
        ? Math.min(Math.max(0, payload.currentTime), duration)
        : Math.max(0, payload.currentTime);

    if (payload.commandId) {
      recentCommandIds.push(payload.commandId);
      if (recentCommandIds.length > 25) recentCommandIds.shift();
    }

    let isPlaying = Boolean(pb.isPlaying);
    if (command === 'play') {
      isPlaying = true;
    } else if (command === 'pause') {
      isPlaying = false;
    }

    const nextPlayback = {
      isPlaying,
      currentTime: clampedTime,
      playbackRate:
        payload.playbackRate !== undefined
          ? payload.playbackRate
          : pb.playbackRate || 1,
      seq: (pb.seq || 0) + 1,
      updatedAt: now,
      lastActorId: participant.id,
      lastActorName: participant.display_name,
      lastCommand: command,
      recentCommandIds,
    };

    const { error } = await this.db
      .from('cinesync_rooms')
      .update({ playback: nextPlayback, updated_at: new Date().toISOString() })
      .eq('code', code);
    if (error) throw error;

    const projected = getProjectedPlaybackFromRow(
      { ...bundle.roomRow, playback: nextPlayback },
      now
    );

    await this.broadcaster(code, 'playback:state', projected);

    return { ok: true, playback: projected };
  }

  async getPlaybackSync(code, participantToken) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    return {
      ok: true,
      playback: getProjectedPlaybackFromRow(auth.bundle.roomRow),
    };
  }

  async sendChatMessage(code, participantToken, text) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    const { participant } = auth;

    const messageRow = {
      id: crypto.randomUUID(),
      room_code: code,
      sender_id: participant.id,
      sender_name: participant.display_name,
      sender_role: participant.role,
      text,
      timestamp: Date.now(),
    };

    const { error } = await this.db.from('cinesync_messages').insert(messageRow);
    if (error) throw error;

    const message = {
      id: messageRow.id,
      senderId: messageRow.sender_id,
      senderName: messageRow.sender_name,
      senderRole: messageRow.sender_role,
      text: messageRow.text,
      timestamp: messageRow.timestamp,
    };

    await this.broadcaster(code, 'chat:receive', message);
    return { ok: true, message };
  }

  async updateVoiceState(code, participantToken, updates) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    const { participant } = auth;

    const dbUpdates = {};
    if (typeof updates.active === 'boolean') {
      dbUpdates.voice_active = updates.active;
      if (!updates.active) dbUpdates.voice_muted = false;
    }
    if (typeof updates.muted === 'boolean') {
      dbUpdates.voice_muted = updates.muted;
    }

    const { error } = await this.db
      .from('cinesync_participants')
      .update(dbUpdates)
      .eq('id', participant.id);
    if (error) throw error;

    const refreshed = await this.getFullRoom(code);
    const serializedRoom = this.serializeRoomBundle(refreshed);
    const updatedParticipant = serializedRoom.participants.find(
      (p) => p.id === participant.id
    );

    await this.broadcaster(code, 'room:participant-updated', {
      participant: updatedParticipant,
    });

    if (typeof updates.active === 'boolean') {
      await this.broadcaster(code, 'voice:call-state', {
        participantId: participant.id,
        displayName: participant.display_name,
        active: updates.active,
      });
    }

    return { ok: true, participant: updatedParticipant };
  }

  async kickGuest(code, participantToken, targetParticipantId = null) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    const { bundle, participant } = auth;

    if (participant.role !== ROLES.HOST) {
      return { error: 'Only the host can remove a guest.', status: 403 };
    }

    const guest = targetParticipantId
      ? bundle.participants.find((p) => p.id === targetParticipantId && p.role === ROLES.GUEST)
      : bundle.participants.find((p) => p.role === ROLES.GUEST);
    if (!guest) {
      return { error: 'Guest not found in the room.', status: 404 };
    }

    const { error } = await this.db
      .from('cinesync_participants')
      .delete()
      .eq('id', guest.id);
    if (error) throw error;

    const serializedGuest = serializeParticipant(guest);

    await this.broadcaster(code, 'room:kicked', {
      targetParticipantId: guest.id,
      reason: 'You were removed from the watch room by the host.',
    });
    await this.broadcaster(code, 'room:participant-left', {
      participant: serializedGuest,
      reason: 'removed_by_host',
    });

    return { ok: true };
  }

  async closeRoom(code, participantToken) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return auth;
    if (auth.participant.role !== ROLES.HOST) {
      return { error: 'Only the host can close the room.', status: 403 };
    }

    const { error } = await this.db.from('cinesync_rooms').delete().eq('code', code);
    if (error) throw error;

    await this.broadcaster(code, 'room:closed', {
      reason: 'Host closed the watch room.',
    });
    return { ok: true };
  }

  async leaveRoom(code, participantToken) {
    const auth = await this.authorizeParticipant(code, participantToken);
    if (auth.error) return { ok: true };

    const { participant } = auth;
    if (participant.role === ROLES.HOST) {
      const { error } = await this.db.from('cinesync_rooms').delete().eq('code', code);
      if (error) throw error;
      await this.broadcaster(code, 'room:closed', {
        reason: 'Host left and ended the watch party.',
      });
      return { ok: true };
    }

    const { error } = await this.db
      .from('cinesync_participants')
      .delete()
      .eq('id', participant.id);
    if (error) throw error;

    await this.broadcaster(code, 'room:participant-left', {
      participant: serializeParticipant(participant),
      reason: 'left',
    });
    return { ok: true };
  }
}
