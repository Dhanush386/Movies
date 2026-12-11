import { SOCKET_EVENTS } from '../../../shared/events.js';
import {
  validateIceCandidatePayload,
  validateSdpPayload,
} from '../utils/validation.js';

export function registerWebrtcHandlers(io, socket, roomManager, rateLimiter) {
  function forwardToPeer(eventName, payload) {
    const ctx = roomManager.getParticipantContext(socket.id);
    if (!ctx) return;

    const peerSocketId = roomManager.getPeerSocketId(ctx.room, ctx.participant.id);
    if (!peerSocketId) return;

    io.to(peerSocketId).emit(eventName, {
      ...payload,
      fromParticipantId: ctx.participant.id,
    });
  }

  socket.on(SOCKET_EVENTS.WEBRTC_OFFER, (payload, ack) => {
    if (!rateLimiter.allow(`webrtc:${socket.id}`, 120, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const validation = validateSdpPayload(payload);
    if (!validation.valid) {
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }
    forwardToPeer(SOCKET_EVENTS.WEBRTC_OFFER, { description: validation.value });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.WEBRTC_ANSWER, (payload, ack) => {
    if (!rateLimiter.allow(`webrtc:${socket.id}`, 120, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const validation = validateSdpPayload(payload);
    if (!validation.valid) {
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }
    forwardToPeer(SOCKET_EVENTS.WEBRTC_ANSWER, { description: validation.value });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, (payload, ack) => {
    if (!rateLimiter.allow(`webrtc:${socket.id}`, 240, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const validation = validateIceCandidatePayload(payload);
    if (!validation.valid) {
      if (typeof ack === 'function') ack({ ok: false, error: validation.error });
      return;
    }
    forwardToPeer(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, { candidate: validation.value });
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, (_payload, ack) => {
    if (!rateLimiter.allow(`webrtc-req:${socket.id}`, 10, 10_000)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Too many stream requests.' });
      return;
    }
    forwardToPeer(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, {});
    if (typeof ack === 'function') ack({ ok: true });
  });
}
