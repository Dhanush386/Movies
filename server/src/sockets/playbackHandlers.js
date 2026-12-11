import { SOCKET_EVENTS } from '../../../shared/events.js';
import { validatePlaybackPayload } from '../utils/validation.js';

export function registerPlaybackHandlers(io, socket, roomManager, rateLimiter) {
  function handlePlaybackCommand(command, payload, ack) {
    if (!rateLimiter.allow(`playback:${socket.id}`, 30, 5_000)) {
      const msg = 'Too many playback commands. Slow down slightly.';
      socket.emit(SOCKET_EVENTS.ROOM_ERROR, { message: msg, code: 'RATE_LIMITED' });
      if (typeof ack === 'function') ack({ ok: false, error: msg });
      return;
    }

    const validation = validatePlaybackPayload(payload);
    if (!validation.valid) {
      socket.emit(SOCKET_EVENTS.ROOM_ERROR, {
        message: validation.error,
        code: 'VALIDATION_ERROR',
      });
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }

    const result = roomManager.applyPlaybackCommand(socket.id, command, validation.value);
    if (result.error) {
      socket.emit(SOCKET_EVENTS.ROOM_ERROR, { message: result.error, code: 'FORBIDDEN' });
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }

    if (!result.duplicate) {
      io.to(result.roomCode).emit(SOCKET_EVENTS.PLAYBACK_STATE, result.playback);
    }

    if (typeof ack === 'function') {
      ack({ ok: true, playback: result.playback });
    }
  }

  socket.on(SOCKET_EVENTS.PLAYBACK_PLAY, (payload, ack) => {
    handlePlaybackCommand('play', payload, ack);
  });

  socket.on(SOCKET_EVENTS.PLAYBACK_PAUSE, (payload, ack) => {
    handlePlaybackCommand('pause', payload, ack);
  });

  socket.on(SOCKET_EVENTS.PLAYBACK_SEEK, (payload, ack) => {
    handlePlaybackCommand('seek', payload, ack);
  });

  socket.on(SOCKET_EVENTS.PLAYBACK_RATE, (payload, ack) => {
    handlePlaybackCommand('rate', payload, ack);
  });

  // Allows a reconnecting or newly ready participant to request the latest authoritative state
  socket.on(SOCKET_EVENTS.PLAYBACK_SYNC, (_payload, ack) => {
    const ctx = roomManager.getParticipantContext(socket.id);
    if (!ctx) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
      return;
    }
    const playback = roomManager.getProjectedPlayback(ctx.room);
    socket.emit(SOCKET_EVENTS.PLAYBACK_SYNC, playback);
    if (typeof ack === 'function') ack({ ok: true, playback });
  });
}
