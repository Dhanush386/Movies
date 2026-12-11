import { SOCKET_EVENTS } from '../../../shared/events.js';
import { validateChatMessage } from '../utils/validation.js';

export function registerChatHandlers(io, socket, roomManager, rateLimiter) {
  socket.on(SOCKET_EVENTS.CHAT_SEND, (payload = {}, ack) => {
    if (!rateLimiter.allow(`chat:${socket.id}`, 10, 10_000)) {
      const msg = 'You are sending messages too quickly. Please wait a few seconds.';
      socket.emit(SOCKET_EVENTS.ROOM_ERROR, { message: msg, code: 'RATE_LIMITED' });
      if (typeof ack === 'function') ack({ ok: false, error: msg });
      return;
    }

    const validation = validateChatMessage(payload.text);
    if (!validation.valid) {
      socket.emit(SOCKET_EVENTS.ROOM_ERROR, {
        message: validation.error,
        code: 'VALIDATION_ERROR',
      });
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }

    const result = roomManager.addChatMessage(socket.id, validation.value);
    if (result.error) {
      socket.emit(SOCKET_EVENTS.ROOM_ERROR, {
        message: result.error,
        code: 'UNAUTHORIZED',
      });
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.CHAT_RECEIVE, result.message);
    if (typeof ack === 'function') ack({ ok: true, message: result.message });
  });

  socket.on(SOCKET_EVENTS.CHAT_SEEN, (payload = {}) => {
    const ctx = roomManager.getParticipantContext(socket.id);
    if (!ctx) return;

    const ts = Number(payload?.lastSeenTimestamp);
    if (!Number.isFinite(ts) || ts <= 0) return;

    socket.to(ctx.room.code).emit(SOCKET_EVENTS.CHAT_SEEN, {
      seenById: ctx.participant.id,
      seenByName: ctx.participant.displayName,
      lastSeenTimestamp: ts,
    });
  });
}
