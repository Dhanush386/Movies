import { SOCKET_EVENTS } from '../../../shared/events.js';
import { SocketRateLimiter } from '../middleware/rateLimiter.js';
import { registerRoomHandlers } from './roomHandlers.js';
import { registerWebrtcHandlers } from './webrtcHandlers.js';
import { registerPlaybackHandlers } from './playbackHandlers.js';
import { registerChatHandlers } from './chatHandlers.js';
import { registerVoiceHandlers } from './voiceHandlers.js';

export function attachSocketHandlers(io, roomManager) {
  const rateLimiter = new SocketRateLimiter();

  // Periodic drift-correction sync heartbeat for playing rooms
  const syncInterval = setInterval(() => {
    for (const room of roomManager.rooms.values()) {
      if (room.playback.isPlaying && room.participants.size > 1) {
        const playback = roomManager.getProjectedPlayback(room);
        io.to(room.code).emit(SOCKET_EVENTS.PLAYBACK_SYNC, playback);
      }
    }
  }, 4000);

  io.on('connection', (socket) => {
    registerRoomHandlers(io, socket, roomManager, rateLimiter);
    registerWebrtcHandlers(io, socket, roomManager, rateLimiter);
    registerPlaybackHandlers(io, socket, roomManager, rateLimiter);
    registerChatHandlers(io, socket, roomManager, rateLimiter);
    registerVoiceHandlers(io, socket, roomManager, rateLimiter);

    socket.on('disconnect', () => {
      rateLimiter.clearPrefix(`create:${socket.id}`);
      rateLimiter.clearPrefix(`join:${socket.id}`);
      rateLimiter.clearPrefix(`webrtc:${socket.id}`);
      rateLimiter.clearPrefix(`webrtc-req:${socket.id}`);
      rateLimiter.clearPrefix(`playback:${socket.id}`);
      rateLimiter.clearPrefix(`chat:${socket.id}`);
      rateLimiter.clearPrefix(`voice:${socket.id}`);

      const disconnectResult = roomManager.handleDisconnect(socket.id, (expired) => {
        if (expired.type === 'room_closed') {
          io.to(expired.roomCode).emit(SOCKET_EVENTS.ROOM_CLOSED, {
            reason: expired.reason,
          });
          io.in(expired.roomCode).socketsLeave(expired.roomCode);
        } else if (expired.type === 'guest_expired') {
          io.to(expired.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_LEFT, {
            participant: expired.participant,
            reason: 'timeout',
          });
        }
      });

      if (disconnectResult) {
        io.to(disconnectResult.roomCode).emit(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, {
          participant: disconnectResult.participant,
        });
      }
    });
  });

  return () => {
    clearInterval(syncInterval);
  };
}
