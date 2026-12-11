import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createVercelApiApp } from '../src/vercel/apiApp.js';
import { SupabaseRoomService } from '../src/services/supabaseRoomService.js';

/**
 * Lightweight in-memory Supabase client stub to verify all Vercel /api/* endpoints
 * and SupabaseRoomService authorization, validation, capacity, playback sync, and broadcasts.
 */
function createInMemorySupabaseStub() {
  const tables = {
    cinesync_rooms: [],
    cinesync_participants: [],
    cinesync_messages: [],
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
        // Emulate ON DELETE CASCADE for rooms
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

describe('Vercel Serverless API (/api/*) + SupabaseRoomService tests', () => {
  let app;
  let broadcasts;

  beforeEach(() => {
    broadcasts = [];
    const stubClient = createInMemorySupabaseStub();
    const broadcaster = vi.fn(async (roomCode, event, payload) => {
      broadcasts.push({ roomCode, event, payload });
    });
    const roomService = new SupabaseRoomService({
      client: stubClient,
      broadcaster,
    });
    app = createVercelApiApp({ roomService });
  });

  it('handles full Vercel API lifecycle: create, status, join, capacity, playback, chat, kick, close', async () => {
    // 1. Health endpoint
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    // 2. Host creates room with capacity 3
    const createRes = await request(app)
      .post('/api/rooms/create')
      .send({ displayName: 'HostAlex', maxParticipants: 3 });
    expect(createRes.status).toBe(201);
    expect(createRes.body.ok).toBe(true);
    const code = createRes.body.room.code;
    const hostToken = createRes.body.participantToken;
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    // 3. Public room status shows space available
    const statusRes = await request(app).get(`/api/rooms/${code}/status`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.exists).toBe(true);
    expect(statusRes.body.hasSpace).toBe(true);

    // 4. Two guests join and broadcast fires
    const joinRes = await request(app)
      .post('/api/rooms/join')
      .send({ roomCode: code, displayName: 'GuestSam' });
    expect(joinRes.status).toBe(200);
    const guestToken = joinRes.body.participantToken;
    const guestId = joinRes.body.participant.id;
    expect(broadcasts.some((b) => b.event === 'room:participant-joined')).toBe(true);

    const joinRes2 = await request(app)
      .post('/api/rooms/join')
      .send({ roomCode: code, displayName: 'GuestMaya' });
    expect(joinRes2.status).toBe(200);

    // 5. Fourth user rejected with 409 ROOM_FULL
    const fourthRes = await request(app)
      .post('/api/rooms/join')
      .send({ roomCode: code, displayName: 'Intruder' });
    expect(fourthRes.status).toBe(409);
    expect(fourthRes.body.code).toBe('ROOM_FULL');

    // 6. Playback command updates authoritative seq & broadcasts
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
    expect(broadcasts.some((b) => b.event === 'playback:state')).toBe(true);

    // 7. Unauthorized chat rejected, authorized chat succeeds & broadcasts
    const badChat = await request(app)
      .post('/api/chat')
      .send({ roomCode: code, participantToken: 'fake-token', text: 'Hack' });
    expect(badChat.status).toBe(401);

    const goodChat = await request(app)
      .post('/api/chat')
      .send({ roomCode: code, participantToken: guestToken, text: 'Movie time!' });
    expect(goodChat.status).toBe(200);
    expect(goodChat.body.message.text).toBe('Movie time!');
    expect(broadcasts.some((b) => b.event === 'chat:receive')).toBe(true);

    // 8. Voice state updates
    const voiceRes = await request(app)
      .post('/api/voice/state')
      .send({ roomCode: code, participantToken: hostToken, active: true, muted: false });
    expect(voiceRes.status).toBe(200);
    expect(voiceRes.body.participant.voiceActive).toBe(true);

    // 9. Host kicks specific guest & closes room
    const kickRes = await request(app)
      .post('/api/rooms/kick')
      .send({
        roomCode: code,
        participantToken: hostToken,
        targetParticipantId: guestId,
      });
    expect(kickRes.status).toBe(200);
    expect(broadcasts.some((b) => b.event === 'room:kicked')).toBe(true);

    const closeRes = await request(app)
      .post('/api/rooms/close')
      .send({ roomCode: code, participantToken: hostToken });
    expect(closeRes.status).toBe(200);
    expect(broadcasts.some((b) => b.event === 'room:closed')).toBe(true);

    const afterClose = await request(app).get(`/api/rooms/${code}/status`);
    expect(afterClose.status).toBe(404);
  });
});
