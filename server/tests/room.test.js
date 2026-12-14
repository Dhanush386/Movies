import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server.js';
import { RoomManager } from '../src/services/roomManager.js';

describe('CineSync HTTP API & RoomManager unit tests', () => {
  let roomManager;
  let app;

  beforeEach(() => {
    roomManager = new RoomManager({ reconnectGraceMs: 200 });
    ({ app } = createApp({ roomManager }));
  });

  afterEach(() => {
    roomManager.destroy();
  });

  it('GET /api/health returns server health and active room count', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('cinesync-server');
    expect(res.body.activeRooms).toBe(0);
  });

  it('GET /api/rooms/:code/status rejects invalid room codes and missing rooms', async () => {
    const badRes = await request(app).get('/api/rooms/12/status');
    expect(badRes.status).toBe(400);
    expect(badRes.body.exists).toBe(false);

    const missingRes = await request(app).get('/api/rooms/ABC123/status');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.exists).toBe(false);
  });

  it('creates unique 6-character rooms, enforces configurable capacity, and updates status', async () => {
    const hostResult = roomManager.createRoom('Alice', 'sock-host', {
      maxParticipants: 3,
    });
    const code = hostResult.room.code;

    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    expect(hostResult.participant.role).toBe('host');
    expect(hostResult.room.settings.maxParticipants).toBe(3);
    expect(hostResult.iceServers.length).toBeGreaterThan(0);

    const openStatus = await request(app).get(`/api/rooms/${code}/status`);
    expect(openStatus.status).toBe(200);
    expect(openStatus.body.exists).toBe(true);
    expect(openStatus.body.hasSpace).toBe(true);
    expect(openStatus.body.maxParticipants).toBe(3);
    expect(openStatus.body.hostName).toBe('Alice');

    const guest1 = roomManager.joinRoom(code, 'Bob', 'sock-guest-1');
    expect(guest1.error).toBeUndefined();
    expect(guest1.participant.role).toBe('guest');

    const guest2 = roomManager.joinRoom(code, 'Charlie', 'sock-guest-2');
    expect(guest2.error).toBeUndefined();
    expect(guest2.participant.role).toBe('guest');

    const fullStatus = await request(app).get(`/api/rooms/${code}/status`);
    expect(fullStatus.status).toBe(200);
    expect(fullStatus.body.hasSpace).toBe(false);

    const fourthUser = roomManager.joinRoom(code, 'Dana', 'sock-dana');
    expect(fourthUser.code).toBe('ROOM_FULL');
  });

  it('rejects duplicate display names in the same room (case-insensitive)', () => {
    const hostResult = roomManager.createRoom('Alice', 'sock-host', {
      maxParticipants: 4,
    });
    const dup = roomManager.joinRoom(hostResult.room.code, 'alice', 'sock-guest');
    expect(dup.code).toBe('DUPLICATE_NAME');
  });

  it('resolves simultaneous playback commands with strictly increasing sequence numbers', () => {
    const host = roomManager.createRoom('Alice', 'sock-host');
    roomManager.joinRoom(host.room.code, 'Bob', 'sock-guest');

    const playCmd = roomManager.applyPlaybackCommand('sock-host', 'play', {
      currentTime: 42.5,
      playbackRate: 1,
      commandId: 'cmd-1',
    });
    expect(playCmd.playback.isPlaying).toBe(true);
    expect(playCmd.playback.seq).toBe(1);

    const seekCmd = roomManager.applyPlaybackCommand('sock-guest', 'seek', {
      currentTime: 120,
      playbackRate: 1,
      commandId: 'cmd-2',
    });
    expect(seekCmd.playback.seq).toBe(2);
    expect(seekCmd.playback.currentTime).toBe(120);
    expect(seekCmd.playback.lastActorName).toBe('Bob');

    // Duplicate commandId is safely ignored without advancing seq
    const dupCmd = roomManager.applyPlaybackCommand('sock-guest', 'seek', {
      currentTime: 120,
      playbackRate: 1,
      commandId: 'cmd-2',
    });
    expect(dupCmd.duplicate).toBe(true);
    expect(dupCmd.playback.seq).toBe(2);
  });

  it('allows host to restrict guest playback controls', () => {
    const host = roomManager.createRoom('Alice', 'sock-host');
    roomManager.joinRoom(host.room.code, 'Bob', 'sock-guest');

    roomManager.updateRoomSettings('sock-host', { guestCanControlPlayback: false });
    const denied = roomManager.applyPlaybackCommand('sock-guest', 'pause', {
      currentTime: 10,
      playbackRate: 1,
    });
    expect(denied.error).toMatch(/restricted/i);
  });
});
