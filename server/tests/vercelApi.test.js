import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createVercelApiApp } from '../src/vercel/apiApp.js';
import { SupabaseRoomService } from '../src/services/supabaseRoomService.js';

/**
 * Lightweight in-memory Supabase client stub to verify all Vercel /api/* endpoints,
 * Supabase Auth verification, 3-movie/month quota, device protection, and paid movie passes.
 */
function createInMemorySupabaseStub() {
  const tables = {
    cinesync_rooms: [],
    cinesync_participants: [],
    cinesync_messages: [],
    cinesync_monthly_usage: [],
    cinesync_device_usage: [],
    cinesync_user_credits: [],
    cinesync_payments: [],
  };

  function makeBuilder(tableName) {
    const state = {
      filters: [],
      orderBy: null,
      limitCount: null,
      op: 'select',
      insertData: null,
      updateData: null,
    };

    const matches = (row) =>
      state.filters.every(([col, val]) => row[col] === val);

    const exec = async () => {
      const rows = tables[tableName];

      if (state.op === 'insert') {
        const items = Array.isArray(state.insertData)
          ? state.insertData
          : [state.insertData];
        for (const item of items) {
          rows.push({
            created_at: new Date().toISOString(),
            ...structuredClone(item),
          });
        }
        return { data: items, error: null };
      }

      if (state.op === 'update') {
        for (const row of rows) {
          if (matches(row)) {
            Object.assign(row, structuredClone(state.updateData));
          }
        }
        return { data: null, error: null };
      }

      if (state.op === 'delete') {
        const removed = rows.filter(matches);
        tables[tableName] = rows.filter((r) => !matches(r));
        if (tableName === 'cinesync_rooms') {
          for (const r of removed) {
            tables.cinesync_participants = tables.cinesync_participants.filter(
              (p) => p.room_code !== r.code
            );
            tables.cinesync_messages = tables.cinesync_messages.filter(
              (m) => m.room_code !== r.code
            );
          }
        }
        return { data: null, error: null };
      }

      let result = rows.filter(matches).map((r) => structuredClone(r));
      if (state.orderBy) {
        const { col, ascending } = state.orderBy;
        result.sort((a, b) =>
          ascending ? (a[col] > b[col] ? 1 : -1) : a[col] < b[col] ? 1 : -1
        );
      }
      if (state.limitCount) {
        result = result.slice(0, state.limitCount);
      }
      return { data: result, error: null };
    };

    const builder = {
      select() {
        return builder;
      },
      insert(data) {
        state.op = 'insert';
        state.insertData = data;
        return builder;
      },
      update(data) {
        state.op = 'update';
        state.updateData = data;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push([col, val]);
        return builder;
      },
      order(col, opts = {}) {
        state.orderBy = { col, ascending: opts.ascending !== false };
        return builder;
      },
      limit(n) {
        state.limitCount = n;
        return builder;
      },
      async maybeSingle() {
        const res = await exec();
        return { data: res.data[0] || null, error: null };
      },
      then(resolve, reject) {
        return exec().then(resolve, reject);
      },
    };

    return builder;
  }

  return {
    from(tableName) {
      return makeBuilder(tableName);
    },
  };
}

const USERS_BY_TOKEN = {
  'token-host': { id: '11111111-1111-1111-1111-111111111111', email: 'host@gmail.com' },
  'token-guest-1': { id: '22222222-2222-2222-2222-222222222222', email: 'guest1@gmail.com' },
  'token-guest-2': { id: '33333333-3333-3333-3333-333333333333', email: 'guest2@gmail.com' },
  'token-alt-gmail': { id: '44444444-4444-4444-4444-444444444444', email: 'secondgmail@gmail.com' },
  'token-admin': { id: '55555555-5555-5555-5555-555555555555', email: 'dhanush74244@gmail.com' },
};

describe('Vercel Serverless API (/api/*) + Auth + 3-Movie Quota + Paid Credits + Device Protection', () => {
  let app;
  let broadcasts;
  let roomService;

  beforeEach(() => {
    broadcasts = [];
    const stubClient = createInMemorySupabaseStub();
    const broadcaster = vi.fn(async (roomCode, event, payload) => {
      broadcasts.push({ roomCode, event, payload });
    });
    const authVerifier = vi.fn(async (token) => {
      const user = USERS_BY_TOKEN[token];
      if (!user) return { error: 'Unauthorized', status: 401 };
      return { user };
    });
    roomService = new SupabaseRoomService({
      client: stubClient,
      broadcaster,
      authVerifier,
    });
    app = createVercelApiApp({ roomService });
  });

  afterEach(() => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
  });

  it('rejects unauthenticated requests and handles full room lifecycle', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const unauthCreate = await request(app)
      .post('/api/rooms/create')
      .send({ displayName: 'Anon' });
    expect(unauthCreate.status).toBe(401);

    const createRes = await request(app)
      .post('/api/rooms/create')
      .set('Authorization', 'Bearer token-host')
      .set('X-Device-Id', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
      .send({ displayName: 'HostAlex', maxParticipants: 3 });
    expect(createRes.status).toBe(201);
    expect(createRes.body.ok).toBe(true);
    const code = createRes.body.room.code;
    const hostToken = createRes.body.participantToken;

    const statusRes = await request(app).get(`/api/rooms/${code}/status`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.exists).toBe(true);
    expect(statusRes.body.hasSpace).toBe(true);

    const joinRes = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-guest-1')
      .set('X-Device-Id', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')
      .send({ roomCode: code, displayName: 'GuestSam' });
    expect(joinRes.status).toBe(200);
    const guestToken = joinRes.body.participantToken;
    const guestId = joinRes.body.participant.id;
    expect(broadcasts.some((b) => b.event === 'room:participant-joined')).toBe(true);

    const joinRes2 = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-guest-2')
      .set('X-Device-Id', 'cccccccccccccccccccccccccccccccc')
      .send({ roomCode: code, displayName: 'GuestMaya' });
    expect(joinRes2.status).toBe(200);

    const fourthRes = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-alt-gmail')
      .set('X-Device-Id', 'dddddddddddddddddddddddddddddddd')
      .send({ roomCode: code, displayName: 'Intruder' });
    expect(fourthRes.status).toBe(409);
    expect(fourthRes.body.code).toBe('ROOM_FULL');

    const playRes = await request(app)
      .post('/api/playback')
      .send({
        roomCode: code,
        participantToken: guestToken,
        command: 'play',
        currentTime: 25.5,
        playbackRate: 1,
        commandId: 'cmd-play-1',
      });
    expect(playRes.status).toBe(200);
    expect(playRes.body.playback.isPlaying).toBe(true);
    expect(playRes.body.playback.seq).toBe(1);

    const goodChat = await request(app)
      .post('/api/chat')
      .send({ roomCode: code, participantToken: guestToken, text: 'Movie time!' });
    expect(goodChat.status).toBe(200);
    expect(goodChat.body.message.text).toBe('Movie time!');

    const kickRes = await request(app)
      .post('/api/rooms/kick')
      .send({
        roomCode: code,
        participantToken: hostToken,
        targetParticipantId: guestId,
      });
    expect(kickRes.status).toBe(200);

    const closeRes = await request(app)
      .post('/api/rooms/close')
      .send({ roomCode: code, participantToken: hostToken });
    expect(closeRes.status).toBe(200);
  });

  it('enforces 3 free movies/month per user & device, blocks extra Gmail on same device, and unlocks via verified paid passes', async () => {
    const phoneDeviceHeaders = {
      'X-Device-Id': '1234567890abcdef1234567890abcdef',
      'X-Device-Fingerprint': 'fedcba0987654321fedcba0987654321',
      'X-Device-Label': 'Android Chrome',
    };

    // Host creates 3 rooms and guest watches 3 different rooms on phoneDeviceHeaders
    for (let i = 0; i < 3; i += 1) {
      const createRes = await request(app)
        .post('/api/rooms/create')
        .set('Authorization', 'Bearer token-host')
        .set('X-Device-Id', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
        .send({ displayName: 'Host', maxParticipants: 4 });
      expect(createRes.status).toBe(201);

      const joinRes = await request(app)
        .post('/api/rooms/join')
        .set('Authorization', 'Bearer token-guest-1')
        .set(phoneDeviceHeaders)
        .send({ roomCode: createRes.body.room.code, displayName: 'Sam' });
      expect(joinRes.status).toBe(200);
      expect(joinRes.body.usage.moviesUsed).toBe(i + 1);
      expect(joinRes.body.usage.moviesRemaining).toBe(3 - (i + 1));
    }

    // Create a 4th room using another host
    const fourthRoom = await request(app)
      .post('/api/rooms/create')
      .set('Authorization', 'Bearer token-guest-2')
      .set('X-Device-Id', 'cccccccccccccccccccccccccccccccc')
      .send({ displayName: 'Host2' });
    expect(fourthRoom.status).toBe(201);

    // 1. Same Gmail (token-guest-1) is blocked at 4th movie
    const blockedSameAccount = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-guest-1')
      .set(phoneDeviceHeaders)
      .send({ roomCode: fourthRoom.body.room.code, displayName: 'Sam' });
    expect(blockedSameAccount.status).toBe(403);
    expect(blockedSameAccount.body.code).toBe('QUOTA_EXCEEDED');

    // 2. Different Gmail (token-alt-gmail) on the SAME phone (same X-Device-Id) is ALSO blocked!
    const blockedAltGmailSameDevice = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-alt-gmail')
      .set(phoneDeviceHeaders)
      .send({ roomCode: fourthRoom.body.room.code, displayName: 'AltSam' });
    expect(blockedAltGmailSameDevice.status).toBe(403);
    expect(blockedAltGmailSameDevice.body.code).toBe('DEVICE_QUOTA_EXCEEDED');

    // 3. Incognito / cleared storage (no X-Device-Id, same X-Device-Fingerprint + IP) is ALSO blocked!
    const blockedIncognito = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-alt-gmail')
      .set('X-Device-Fingerprint', phoneDeviceHeaders['X-Device-Fingerprint'])
      .send({ roomCode: fourthRoom.body.room.code, displayName: 'IncognitoSam' });
    expect(blockedIncognito.status).toBe(403);
    expect(blockedIncognito.body.code).toBe('DEVICE_QUOTA_EXCEEDED');

    // 4. Verify Razorpay payment grants 5 extra passes and rejects bad signature & duplicate payment
    process.env.RAZORPAY_KEY_ID = 'rzp_test_123';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_xyz';

    const badSigRes = await request(app)
      .post('/api/billing/verify-razorpay')
      .set('Authorization', 'Bearer token-guest-1')
      .send({
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: 'wrong_sig',
        planId: 'pack_5',
      });
    expect(badSigRes.status).toBe(400);

    const validSig = crypto
      .createHmac('sha256', 'rzp_secret_xyz')
      .update('order_1|pay_1')
      .digest('hex');

    const verifyPayRes = await request(app)
      .post('/api/billing/verify-razorpay')
      .set('Authorization', 'Bearer token-guest-1')
      .set(phoneDeviceHeaders)
      .send({
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: validSig,
        planId: 'pack_5',
      });
    expect(verifyPayRes.status).toBe(200);
    expect(verifyPayRes.body.usage.extraCredits).toBe(5);
    expect(verifyPayRes.body.usage.moviesRemaining).toBe(5);

    // Replaying same paymentId does not double-credit
    const replayPayRes = await request(app)
      .post('/api/billing/verify-razorpay')
      .set('Authorization', 'Bearer token-guest-1')
      .set(phoneDeviceHeaders)
      .send({
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: validSig,
        planId: 'pack_5',
      });
    expect(replayPayRes.status).toBe(200);
    expect(replayPayRes.body.duplicate).toBe(true);
    expect(replayPayRes.body.usage.extraCredits).toBe(5);

    // 5. Guest can now join the 4th room using 1 paid credit (leaving 4 extra passes)
    const paidJoinRes = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-guest-1')
      .set(phoneDeviceHeaders)
      .send({ roomCode: fourthRoom.body.room.code, displayName: 'Sam' });
    expect(paidJoinRes.status).toBe(200);
    expect(paidJoinRes.body.usage.extraCredits).toBe(4);

    // 6. Unlimited admin (dhanush74244@gmail.com) bypasses both account and device limits
    const adminUsage = await request(app)
      .get('/api/account/usage')
      .set('Authorization', 'Bearer token-admin')
      .set(phoneDeviceHeaders);
    expect(adminUsage.status).toBe(200);
    expect(adminUsage.body.usage.isUnlimited).toBe(true);

    const adminRoom = await request(app)
      .post('/api/rooms/create')
      .set('Authorization', 'Bearer token-admin')
      .set(phoneDeviceHeaders)
      .send({ displayName: 'Dhanush' });
    expect(adminRoom.status).toBe(201);
  });

  it('validates empty fields, invalid inputs, duplicate names, and malformed JSON cleanly', async () => {
    // 1. Empty / whitespace display name rejected
    const emptyName = await request(app)
      .post('/api/rooms/create')
      .set('Authorization', 'Bearer token-host')
      .send({ displayName: '   ' });
    expect(emptyName.status).toBe(400);

    // 2. Out-of-range maxParticipants rejected
    const badMax = await request(app)
      .post('/api/rooms/create')
      .set('Authorization', 'Bearer token-host')
      .send({ displayName: 'Alex', maxParticipants: 99 });
    expect(badMax.status).toBe(400);

    // 3. Valid room creation, then duplicate name rejected with 409 DUPLICATE_NAME
    const created = await request(app)
      .post('/api/rooms/create')
      .set('Authorization', 'Bearer token-host')
      .send({ displayName: 'Alex', maxParticipants: 4 });
    expect(created.status).toBe(201);

    const dupName = await request(app)
      .post('/api/rooms/join')
      .set('Authorization', 'Bearer token-guest-1')
      .send({ roomCode: created.body.room.code, displayName: 'alex' });
    expect(dupName.status).toBe(409);
    expect(dupName.body.code).toBe('DUPLICATE_NAME');

    // 4. Empty chat, oversized chat, invalid playback, invalid settings, invalid voice state
    const emptyChat = await request(app)
      .post('/api/chat')
      .send({
        roomCode: created.body.room.code,
        participantToken: created.body.participantToken,
        text: '   ',
      });
    expect(emptyChat.status).toBe(400);

    const longChat = await request(app)
      .post('/api/chat')
      .send({
        roomCode: created.body.room.code,
        participantToken: created.body.participantToken,
        text: 'x'.repeat(501),
      });
    expect(longChat.status).toBe(400);

    const badPlayback = await request(app)
      .post('/api/playback')
      .send({
        roomCode: created.body.room.code,
        participantToken: created.body.participantToken,
        command: 'play',
        currentTime: -5,
      });
    expect(badPlayback.status).toBe(400);

    const badSettings = await request(app)
      .post('/api/rooms/settings')
      .send({
        roomCode: created.body.room.code,
        participantToken: created.body.participantToken,
        guestCanControlPlayback: 'yes',
      });
    expect(badSettings.status).toBe(400);

    const badVoice = await request(app)
      .post('/api/voice/state')
      .send({
        roomCode: created.body.room.code,
        participantToken: created.body.participantToken,
      });
    expect(badVoice.status).toBe(400);

    // 5. Malformed JSON returns 400 (not 500)
    const malformed = await request(app)
      .post('/api/rooms/create')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(malformed.status).toBe(400);
  });
});
