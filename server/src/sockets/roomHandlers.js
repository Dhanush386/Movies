import { SOCKET_EVENTS } from '../../../shared/events.js';
import {
  validateDisplayName,
  validateMaxParticipants,
  validateRoomCode,
  validateRoomSettingsPayload,
  validateStreamStatePayload,
} from '../utils/validation.js';

function emitError(socket, ack, message, code = 'ROOM_ERROR') {
  const errPayload = { message, code };
  socket.emit(SOCKET_EVENTS.ROOM_ERROR, errPayload);
  if (typeof ack === 'function') {
    ack({ ok: false, error: message, code });
  }
}

export function registerRoomHandlers(io, socket, roomManager, rateLimiter) {
  socket.on(SOCKET_EVENTS.ROOM_CREATE, (payload, ack) => {
    const safePayload = payload || {};
    if (!rateLimiter.allow(`create:${socket.id}`, 5, 30_000)) {
      return emitError(socket, ack, 'Too many room creation attempts. Please wait.', 'RATE_LIMITED');
    }

    const nameCheck = validateDisplayName(safePayload.displayName);
    if (!nameCheck.valid) {
      return emitError(socket, ack, nameCheck.error, 'VALIDATION_ERROR');
    }

    const maxCheck = validateMaxParticipants(safePayload.maxParticipants);
    if (!maxCheck.valid) {
      return emitError(socket, ack, maxCheck.error, 'VALIDATION_ERROR');
    }

    const result = roomManager.createRoom(nameCheck.value, socket.id, {
      maxParticipants: maxCheck.value,
    });
    socket.join(result.room.code);

    const response = {
      ok: true,
      room: result.room,
      participant: result.participant,
      participantToken: result.participantToken,
      iceServers: result.iceServers,
    };

    socket.emit(SOCKET_EVENTS.ROOM_CREATED, response);
    if (typeof ack === 'function') ack(response);
  });

  socket.on(SOCKET_EVENTS.ROOM_JOIN, (payload, ack) => {
    const safePayload = payload || {};
    if (!rateLimiter.allow(`join:${socket.id}`, 10, 30_000)) {
      return emitError(socket, ack, 'Too many join attempts. Please wait a moment.', 'RATE_LIMITED');
    }

    const codeCheck = validateRoomCode(safePayload.roomCode);
    if (!codeCheck.valid) {
      return emitError(socket, ack, codeCheck.error, 'INVALID_CODE');
    }

    const nameCheck = validateDisplayName(safePayload.displayName);
    if (!nameCheck.valid) {
      return emitError(socket, ack, nameCheck.error, 'VALIDATION_ERROR');
    }

    const result = roomManager.joinRoom(
      codeCheck.value,
      nameCheck.value,
      socket.id,
      safePayload.participantToken || null
    );

    if (result.error) {
      return emitError(socket, ack, result.error, result.code || 'JOIN_FAILED');
    }

    socket.join(result.room.code);

    const response = {
      ok: true,
      rejoined: Boolean(result.rejoined),
      room: result.room,
      participant: result.participant,
      participantToken: result.participantToken,
      iceServers: result.iceServers,
    };

    socket.emit(SOCKET_EVENTS.ROOM_JOINED, response);
    socket.to(result.room.code).emit(
      result.rejoined
        ? SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED
        : SOCKET_EVENTS.ROOM_PARTICIPANT_JOINED,
      {
        participant: result.participant,
        participants: result.room.participants,
      }
    );

    if (typeof ack === 'function') ack(response);
  });

  socket.on(SOCKET_EVENTS.ROOM_REJOIN, (payload, ack) => {
    const safePayload = payload || {};
    const codeCheck = validateRoomCode(safePayload.roomCode);
    if (!codeCheck.valid) {
      return emitError(socket, ack, codeCheck.error, 'INVALID_CODE');
    }

    const result = roomManager.rejoinRoom(
      codeCheck.value,
      safePayload.participantToken,
      socket.id
    );

    if (result.error) {
      return emitError(socket, ack, result.error, result.code || 'REJOIN_FAILED');
    }

    socket.join(result.room.code);

    const response = {
      ok: true,
      rejoined: true,
      room: result.room,
      participant: result.participant,
      participantToken: result.participantToken,
      iceServers: result.iceServers,
    };

    socket.emit(SOCKET_EVENTS.ROOM_JOINED, response);
    socket.to(result.room.code).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, {
      participant: result.participant,
      participants: result.room.participants,
    });

    if (typeof ack === 'function') ack(response);
  });

  socket.on(SOCKET_EVENTS.WEBRTC_STREAM_STATE, (payload, ack) => {
    const validation = validateStreamStatePayload(payload || {});
    if (!validation.valid) {
      return emitError(socket, ack, validation.error, 'VALIDATION_ERROR');
    }

    const result = roomManager.updateStreamState(socket.id, validation.value);
    if (result.error) {
      return emitError(socket, ack, result.error, 'UNAUTHORIZED');
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, {
      participant: result.participant,
      settings: result.settings,
    });

    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.ROOM_SETTINGS_UPDATE, (payload, ack) => {
    const settingsCheck = validateRoomSettingsPayload(payload || {});
    if (!settingsCheck.valid) {
      return emitError(socket, ack, settingsCheck.error, 'VALIDATION_ERROR');
    }
    const result = roomManager.updateRoomSettings(socket.id, settingsCheck.value);
    if (result.error) {
      return emitError(socket, ack, result.error, 'FORBIDDEN');
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_SETTINGS_UPDATED, {
      settings: result.settings,
    });
    if (typeof ack === 'function') ack({ ok: true, settings: result.settings });
  });

  socket.on(SOCKET_EVENTS.ROOM_KICK, (payload, ack) => {
    const result = roomManager.kickGuest(socket.id, payload?.targetParticipantId || null);
    if (result.error) {
      return emitError(socket, ack, result.error, 'FORBIDDEN');
    }

    if (result.kickedSocketId) {
      const targetSocket = io.sockets.sockets.get(result.kickedSocketId);
      if (targetSocket) {
        targetSocket.emit(SOCKET_EVENTS.ROOM_KICKED, {
          reason: 'You were removed from the watch room by the host.',
        });
        targetSocket.leave(result.roomCode);
      }
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_LEFT, {
      participant: result.kickedParticipant,
      reason: 'removed_by_host',
    });

    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.ROOM_CLOSE, (_payload, ack) => {
    const result = roomManager.closeRoom(socket.id);
    if (!result || result.error) {
      return emitError(socket, ack, result?.error || 'Could not close room.', 'FORBIDDEN');
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_CLOSED, {
      reason: result.reason,
    });
    io.in(result.roomCode).socketsLeave(result.roomCode);

    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.ROOM_LEAVE, (_payload, ack) => {
    const result = roomManager.leaveRoom(socket.id);
    if (!result) {
      if (typeof ack === 'function') ack({ ok: true });
      return;
    }

    socket.leave(result.roomCode);

    if (result.action === 'room_closed') {
      io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_CLOSED, {
        reason: result.reason,
      });
      io.in(result.roomCode).socketsLeave(result.roomCode);
    } else if (result.action === 'guest_left') {
      io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_LEFT, {
        participant: result.participant,
        reason: 'left',
      });
    }

    if (typeof ack === 'function') ack({ ok: true });
  });
}
