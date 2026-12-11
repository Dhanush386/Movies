import { SOCKET_EVENTS } from '../../../shared/events.js';
import {
  validateIceCandidatePayload,
  validateSdpPayload,
} from '../utils/validation.js';

export function registerVoiceHandlers(io, socket, roomManager, rateLimiter) {
  function forwardToPeer(eventName, payload, targetParticipantId = null) {
    const ctx = roomManager.getParticipantContext(socket.id);
    if (!ctx) return false;

    const peerSocketId = roomManager.getPeerSocketId(
      ctx.room,
      ctx.participant.id,
      targetParticipantId
    );
    if (!peerSocketId) return false;

    io.to(peerSocketId).emit(eventName, {
      ...payload,
      fromParticipantId: ctx.participant.id,
      targetParticipantId: targetParticipantId || undefined,
    });
    return true;
  }

  socket.on(SOCKET_EVENTS.VOICE_OFFER, (payload, ack) => {
    if (!rateLimiter.allow(`voice:${socket.id}`, 120, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const validation = validateSdpPayload(payload);
    if (!validation.valid) {
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }
    const delivered = forwardToPeer(
      SOCKET_EVENTS.VOICE_OFFER,
      { description: validation.value },
      payload?.targetParticipantId || null
    );
    if (typeof ack === 'function') ack({ ok: delivered });
  });

  socket.on(SOCKET_EVENTS.VOICE_ANSWER, (payload, ack) => {
    if (!rateLimiter.allow(`voice:${socket.id}`, 120, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const validation = validateSdpPayload(payload);
    if (!validation.valid) {
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }
    const delivered = forwardToPeer(
      SOCKET_EVENTS.VOICE_ANSWER,
      { description: validation.value },
      payload?.targetParticipantId || null
    );
    if (typeof ack === 'function') ack({ ok: delivered });
  });

  socket.on(SOCKET_EVENTS.VOICE_ICE_CANDIDATE, (payload, ack) => {
    if (!rateLimiter.allow(`voice:${socket.id}`, 480, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const validation = validateIceCandidatePayload(payload);
    if (!validation.valid) {
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }
    forwardToPeer(
      SOCKET_EVENTS.VOICE_ICE_CANDIDATE,
      { candidate: validation.value },
      payload?.targetParticipantId || null
    );
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.VOICE_MUTE_STATE, (payload = {}, ack) => {
    const result = roomManager.updateVoiceState(socket.id, {
      voiceMuted: Boolean(payload.muted),
    });
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, {
      participant: result.participant,
    });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.VOICE_CALL_STATE, (payload = {}, ack) => {
    const active = Boolean(payload.active);
    const result = roomManager.updateVoiceState(socket.id, {
      voiceActive: active,
      voiceMuted: active ? Boolean(payload.muted) : false,
    });
    if (result.error) {
      if (typeof ack === 'function') ack({ ok: false, error: result.error });
      return;
    }

    io.to(result.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, {
      participant: result.participant,
    });
    socket.to(result.roomCode).emit(SOCKET_EVENTS.VOICE_CALL_STATE, {
      participantId: result.participant.id,
      displayName: result.participant.displayName,
      active,
    });

    if (typeof ack === 'function') ack({ ok: true });
  });
}
