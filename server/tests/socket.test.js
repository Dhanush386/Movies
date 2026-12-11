import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { io as ioc } from 'socket.io-client';
import { createServer } from '../src/server.js';
import { RoomManager } from '../src/services/roomManager.js';
import { SOCKET_EVENTS } from '../../shared/events.js';

function waitForEvent(socket, eventName) {
  return new Promise((resolve) => {
    socket.once(eventName, resolve);
  });
}

function emitAck(socket, eventName, payload) {
  return new Promise((resolve) => {
    socket.emit(eventName, payload, resolve);
  });
}

describe('CineSync Socket.IO real-time integration tests', () => {
  let server;
  let port;
  let clients = [];

  beforeEach(async () => {
    const roomManager = new RoomManager({ reconnectGraceMs: 5000 });
    server = createServer({ roomManager });
    await new Promise((resolve) => {
      server.httpServer.listen(0, '127.0.0.1', () => {
        port = server.httpServer.address().port;
        resolve();
      });
    });
  });

  afterEach(async () => {
    for (const client of clients) {
      if (client.connected) client.disconnect();
    }
    clients = [];
    await server.close();
  });

  function connectClient() {
    const client = ioc(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      forceNew: true,
    });
    clients.push(client);
    return new Promise((resolve) => {
      client.on('connect', () => resolve(client));
    });
  }

  it('creates a room, joins guest, syncs playback, relays chat & WebRTC signaling, and handles kick/rejoin', async () => {
    const host = await connectClient();
    const guest = await connectClient();

    // 1. Host creates room
    const created = await emitAck(host, SOCKET_EVENTS.ROOM_CREATE, {
      displayName: 'HostUser',
    });
    expect(created.ok).toBe(true);
    expect(created.room.code).toHaveLength(6);

    // 2. Guest joins room and host is notified
    const hostNotified = waitForEvent(host, SOCKET_EVENTS.ROOM_PARTICIPANT_JOINED);
    const joined = await emitAck(guest, SOCKET_EVENTS.ROOM_JOIN, {
      roomCode: created.room.code,
      displayName: 'GuestUser',
    });
    expect(joined.ok).toBe(true);
    const joinNotice = await hostNotified;
    expect(joinNotice.participant.displayName).toBe('GuestUser');

    // 3. Playback sync broadcast
    const guestStatePromise = waitForEvent(guest, SOCKET_EVENTS.PLAYBACK_STATE);
    const playAck = await emitAck(host, SOCKET_EVENTS.PLAYBACK_PLAY, {
      currentTime: 15.5,
      playbackRate: 1,
      commandId: 'c1',
    });
    expect(playAck.ok).toBe(true);
    const guestPlayback = await guestStatePromise;
    expect(guestPlayback.isPlaying).toBe(true);
    expect(guestPlayback.currentTime).toBe(15.5);
    expect(guestPlayback.seq).toBe(1);

    // 4. WebRTC offer forwarding to peer only
    const offerPromise = waitForEvent(guest, SOCKET_EVENTS.WEBRTC_OFFER);
    await emitAck(host, SOCKET_EVENTS.WEBRTC_OFFER, {
      description: { type: 'offer', sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n' },
    });
    const receivedOffer = await offerPromise;
    expect(receivedOffer.description.type).toBe('offer');

    // 5. Chat authorization and delivery
    const outsider = await connectClient();
    const outsiderAck = await emitAck(outsider, SOCKET_EVENTS.CHAT_SEND, {
      text: 'Unauthorized message',
    });
    expect(outsiderAck.ok).toBe(false);

    const chatPromise = waitForEvent(host, SOCKET_EVENTS.CHAT_RECEIVE);
    const chatAck = await emitAck(guest, SOCKET_EVENTS.CHAT_SEND, {
      text: 'Hello from mobile!',
    });
    expect(chatAck.ok).toBe(true);
    const receivedChat = await chatPromise;
    expect(receivedChat.text).toBe('Hello from mobile!');
    expect(receivedChat.senderName).toBe('GuestUser');

    // 6. Reconnection via participant token
    const savedToken = joined.participantToken;
    guest.disconnect();
    const guestReconnect = await connectClient();
    const rejoined = await emitAck(guestReconnect, SOCKET_EVENTS.ROOM_REJOIN, {
      roomCode: created.room.code,
      participantToken: savedToken,
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.room.chatHistory).toHaveLength(1);

    // 7. Host kicks specific guest
    const kickedPromise = waitForEvent(guestReconnect, SOCKET_EVENTS.ROOM_KICKED);
    const kickAck = await emitAck(host, SOCKET_EVENTS.ROOM_KICK, {
      targetParticipantId: joined.participant.id,
    });
    expect(kickAck.ok).toBe(true);
    const kickedNotice = await kickedPromise;
    expect(kickedNotice.reason).toMatch(/removed/i);
  });

  it('routes targeted WebRTC offers to the intended guest in multi-guest rooms', async () => {
    const host = await connectClient();
    const guest1 = await connectClient();
    const guest2 = await connectClient();

    const created = await emitAck(host, SOCKET_EVENTS.ROOM_CREATE, {
      displayName: 'Host',
      maxParticipants: 4,
    });
    const j1 = await emitAck(guest1, SOCKET_EVENTS.ROOM_JOIN, {
      roomCode: created.room.code,
      displayName: 'GuestOne',
    });
    const j2 = await emitAck(guest2, SOCKET_EVENTS.ROOM_JOIN, {
      roomCode: created.room.code,
      displayName: 'GuestTwo',
    });

    let guest1SawOffer = false;
    guest1.on(SOCKET_EVENTS.WEBRTC_OFFER, () => {
      guest1SawOffer = true;
    });

    const guest2OfferPromise = waitForEvent(guest2, SOCKET_EVENTS.WEBRTC_OFFER);
    await emitAck(host, SOCKET_EVENTS.WEBRTC_OFFER, {
      targetParticipantId: j2.participant.id,
      description: { type: 'offer', sdp: 'v=0\r\no=- 999 2 IN IP4 127.0.0.1\r\n' },
    });

    const offerFor2 = await guest2OfferPromise;
    expect(offerFor2.targetParticipantId).toBe(j2.participant.id);
    expect(guest1SawOffer).toBe(false);
    expect(j1.participant.id).not.toBe(j2.participant.id);
  });

  it('closes room for guest when host closes the room', async () => {
    const host = await connectClient();
    const guest = await connectClient();

    const created = await emitAck(host, SOCKET_EVENTS.ROOM_CREATE, { displayName: 'Host' });
    await emitAck(guest, SOCKET_EVENTS.ROOM_JOIN, {
      roomCode: created.room.code,
      displayName: 'Guest',
    });

    const closedPromise = waitForEvent(guest, SOCKET_EVENTS.ROOM_CLOSED);
    await emitAck(host, SOCKET_EVENTS.ROOM_CLOSE, {});
    const closedEvent = await closedPromise;
    expect(closedEvent.reason).toMatch(/closed/i);
  });
});
