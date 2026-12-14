import crypto from 'node:crypto';
import { ROOM_CONSTRAINTS, ROLES, STREAM_STATUS } from '../../../shared/events.js';
import { generateSecureToken, generateUniqueRoomCode } from '../utils/roomCode.js';
import { getIceServersForParticipant } from '../config/iceServers.js';

/**
 * In-memory RoomManager for CineSync v1.
 * NOTE: Rooms are stored in server memory only. Restarting the backend clears active rooms.
 */
export class RoomManager {
  constructor({ reconnectGraceMs = ROOM_CONSTRAINTS.RECONNECT_GRACE_MS } = {}) {
    this.rooms = new Map();
    this.socketIndex = new Map(); // socketId -> { roomCode, participantId }
    this.reconnectGraceMs = reconnectGraceMs;
  }

  getRoomCount() {
    return this.rooms.size;
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(code.toUpperCase()) || null;
  }

  getParticipantContext(socketId) {
    const link = this.socketIndex.get(socketId);
    if (!link) return null;
    const room = this.rooms.get(link.roomCode);
    if (!room) {
      this.socketIndex.delete(socketId);
      return null;
    }
    const participant = room.participants.get(link.participantId);
    if (!participant) {
      this.socketIndex.delete(socketId);
      return null;
    }
    return { room, participant };
  }

  serializeParticipant(p) {
    return {
      id: p.id,
      role: p.role,
      displayName: p.displayName,
      online: p.online,
      streamStatus: p.streamStatus,
      voiceActive: p.voiceActive,
      voiceMuted: p.voiceMuted,
      joinedAt: p.joinedAt,
    };
  }

  getProjectedPlayback(room, now = Date.now()) {
    const pb = room.playback;
    let currentTime = pb.currentTime;
    if (pb.isPlaying) {
      const elapsedSec = Math.max(0, (now - pb.updatedAt) / 1000);
      currentTime = pb.currentTime + elapsedSec * pb.playbackRate;
    }
    if (room.settings.movieDuration > 0) {
      currentTime = Math.min(currentTime, room.settings.movieDuration);
    }
    currentTime = Math.max(0, currentTime);

    return {
      isPlaying: pb.isPlaying,
      currentTime,
      playbackRate: pb.playbackRate,
      seq: pb.seq,
      serverTimestamp: now,
      lastActorId: pb.lastActorId,
      lastActorName: pb.lastActorName,
      lastCommand: pb.lastCommand,
    };
  }

  serializeRoom(room) {
    return {
      code: room.code,
      createdAt: room.createdAt,
      hostId: room.hostId,
      participants: Array.from(room.participants.values()).map((p) => this.serializeParticipant(p)),
      settings: { ...room.settings },
      playback: this.getProjectedPlayback(room),
      chatHistory: [...room.chatHistory],
    };
  }

  getPublicRoomStatus(code) {
    const room = this.getRoom(code);
    if (!room) {
      return { exists: false, hasSpace: false };
    }
    const host = room.participants.get(room.hostId);
    const maxParticipants =
      room.settings.maxParticipants || ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;
    return {
      exists: true,
      hasSpace: room.participants.size < maxParticipants,
      participantCount: room.participants.size,
      maxParticipants,
      hostOnline: Boolean(host?.online),
      hostName: host?.displayName || 'Host',
      movieTitle: room.settings.movieTitle || '',
    };
  }

  createRoom(displayName, socketId, options = {}) {
    // Ensure a socket isn't silently left in an old room
    this.removeSocketIfBound(socketId);

    const requestedMax = Number.parseInt(options.maxParticipants, 10);
    const maxParticipants = Number.isFinite(requestedMax)
      ? Math.min(
          Math.max(requestedMax, ROOM_CONSTRAINTS.MIN_PARTICIPANTS),
          ROOM_CONSTRAINTS.MAX_PARTICIPANTS
        )
      : ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;

    const code = generateUniqueRoomCode(this.rooms);
    const hostId = crypto.randomUUID();
    const token = generateSecureToken();
    const now = Date.now();

    const host = {
      id: hostId,
      token,
      role: ROLES.HOST,
      displayName,
      socketId,
      online: true,
      streamStatus: STREAM_STATUS.IDLE,
      voiceActive: false,
      voiceMuted: false,
      joinedAt: now,
      disconnectedAt: null,
      cleanupTimer: null,
    };

    const room = {
      code,
      createdAt: now,
      hostId,
      participants: new Map([[hostId, host]]),
      settings: {
        maxParticipants,
        guestCanControlPlayback: true,
        movieTitle: '',
        movieDuration: 0,
        movieReady: false,
      },
      playback: {
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1,
        seq: 0,
        updatedAt: now,
        lastActorId: hostId,
        lastActorName: displayName,
        lastCommand: 'init',
        recentCommandIds: [],
      },
      chatHistory: [],
    };

    this.rooms.set(code, room);
    this.socketIndex.set(socketId, { roomCode: code, participantId: hostId });

    return {
      room: this.serializeRoom(room),
      participant: this.serializeParticipant(host),
      participantToken: token,
      iceServers: getIceServersForParticipant(code, hostId),
    };
  }

  joinRoom(code, displayName, socketId, existingToken = null) {
    const room = this.getRoom(code);
    if (!room) {
      return { error: 'Room not found. Double-check the 6-character code.', code: 'ROOM_NOT_FOUND' };
    }

    // If caller passes an existing reconnect token belonging to a participant in this room, reclaim it
    if (existingToken) {
      const matched = Array.from(room.participants.values()).find(
        (p) => p.token === existingToken
      );
      if (matched) {
        return this.reclaimParticipant(room, matched, socketId, displayName);
      }
    }

    const maxParticipants =
      room.settings.maxParticipants || ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;
    if (room.participants.size >= maxParticipants) {
      const offlineGuest = Array.from(room.participants.values()).find(
        (p) => p.role === ROLES.GUEST && !p.online
      );
      if (offlineGuest) {
        return {
          error: 'A guest is temporarily reconnecting. Please wait or ask the host to free the slot.',
          code: 'GUEST_RECONNECTING',
        };
      }
      return {
        error: `This watch room is full (${maxParticipants}/${maxParticipants} participants).`,
        code: 'ROOM_FULL',
      };
    }

    const host = room.participants.get(room.hostId);
    if (!host) {
      return { error: 'This watch room is no longer active.', code: 'ROOM_CLOSED' };
    }

    const normalizedName = displayName.trim().toLowerCase();
    const duplicateName = Array.from(room.participants.values()).some(
      (p) => p.displayName.trim().toLowerCase() === normalizedName
    );
    if (duplicateName) {
      return {
        error: `Display name "${displayName}" is already in use in this room. Please choose another name.`,
        code: 'DUPLICATE_NAME',
      };
    }

    this.removeSocketIfBound(socketId);

    const guestId = crypto.randomUUID();
    const token = generateSecureToken();
    const now = Date.now();

    const guest = {
      id: guestId,
      token,
      role: ROLES.GUEST,
      displayName,
      socketId,
      online: true,
      streamStatus: room.settings.movieReady
        ? STREAM_STATUS.CONNECTING
        : STREAM_STATUS.WAITING_FOR_HOST,
      voiceActive: false,
      voiceMuted: false,
      joinedAt: now,
      disconnectedAt: null,
      cleanupTimer: null,
    };

    room.participants.set(guestId, guest);
    this.socketIndex.set(socketId, { roomCode: room.code, participantId: guestId });

    return {
      room: this.serializeRoom(room),
      participant: this.serializeParticipant(guest),
      participantToken: token,
      iceServers: getIceServersForParticipant(room.code, guestId),
    };
  }

  rejoinRoom(code, participantToken, socketId) {
    const room = this.getRoom(code);
    if (!room) {
      return { error: 'This watch room has closed or expired.', code: 'ROOM_NOT_FOUND' };
    }
    if (!participantToken || typeof participantToken !== 'string') {
      return { error: 'Missing session credentials.', code: 'UNAUTHORIZED' };
    }

    const participant = Array.from(room.participants.values()).find(
      (p) => p.token === participantToken
    );
    if (!participant) {
      return { error: 'Your session is no longer valid for this room.', code: 'UNAUTHORIZED' };
    }

    return this.reclaimParticipant(room, participant, socketId);
  }

  reclaimParticipant(room, participant, newSocketId, updatedName = null) {
    if (participant.cleanupTimer) {
      clearTimeout(participant.cleanupTimer);
      participant.cleanupTimer = null;
    }

    if (participant.socketId && participant.socketId !== newSocketId) {
      this.socketIndex.delete(participant.socketId);
    }

    this.removeSocketIfBound(newSocketId);

    participant.socketId = newSocketId;
    participant.online = true;
    participant.disconnectedAt = null;
    if (updatedName) {
      participant.displayName = updatedName;
    }

    this.socketIndex.set(newSocketId, {
      roomCode: room.code,
      participantId: participant.id,
    });

    return {
      rejoined: true,
      room: this.serializeRoom(room),
      participant: this.serializeParticipant(participant),
      participantToken: participant.token,
      iceServers: getIceServersForParticipant(room.code, participant.id),
    };
  }

  removeSocketIfBound(socketId) {
    const existing = this.socketIndex.get(socketId);
    if (existing) {
      this.socketIndex.delete(socketId);
    }
  }

  getPeerSocketId(room, participantId, targetParticipantId = null) {
    if (targetParticipantId) {
      const target = room.participants.get(targetParticipantId);
      return target && target.id !== participantId && target.online && target.socketId
        ? target.socketId
        : null;
    }
    for (const p of room.participants.values()) {
      if (p.id !== participantId && p.online && p.socketId) {
        return p.socketId;
      }
    }
    return null;
  }

  updateStreamState(socketId, updates) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return { error: 'Not in a room.' };
    const { room, participant } = ctx;

    if (updates.status !== undefined) {
      participant.streamStatus = updates.status;
    }

    if (participant.role === ROLES.HOST) {
      if (updates.movieTitle !== undefined) room.settings.movieTitle = updates.movieTitle;
      if (updates.movieDuration !== undefined) room.settings.movieDuration = updates.movieDuration;
      if (updates.movieReady !== undefined) room.settings.movieReady = updates.movieReady;
    }

    return {
      roomCode: room.code,
      participant: this.serializeParticipant(participant),
      settings: { ...room.settings },
    };
  }

  updateRoomSettings(socketId, updates) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return { error: 'Not in a room.' };
    const { room, participant } = ctx;

    if (participant.role !== ROLES.HOST) {
      return { error: 'Only the host can modify room settings.' };
    }

    if (typeof updates?.guestCanControlPlayback === 'boolean') {
      room.settings.guestCanControlPlayback = updates.guestCanControlPlayback;
    }

    return {
      roomCode: room.code,
      settings: { ...room.settings },
    };
  }

  applyPlaybackCommand(socketId, command, payload) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return { error: 'You are not connected to an active watch room.' };

    const { room, participant } = ctx;
    if (participant.role !== ROLES.HOST && !room.settings.guestCanControlPlayback) {
      return { error: 'Host has restricted playback controls.' };
    }

    const pb = room.playback;
    if (payload.commandId && pb.recentCommandIds.includes(payload.commandId)) {
      return { duplicate: true, roomCode: room.code, playback: this.getProjectedPlayback(room) };
    }

    const now = Date.now();
    const clampedTime =
      room.settings.movieDuration > 0
        ? Math.min(Math.max(0, payload.currentTime), room.settings.movieDuration)
        : Math.max(0, payload.currentTime);

    // Deduplicate rapid identical non-seek commands
    if (command === 'play' && pb.isPlaying && Math.abs(this.getProjectedPlayback(room, now).currentTime - clampedTime) < 0.35) {
      // Still advance if explicit play with slight time correction? Only if time differs slightly; otherwise avoid echo loops
    }

    if (payload.commandId) {
      pb.recentCommandIds.push(payload.commandId);
      if (pb.recentCommandIds.length > 25) {
        pb.recentCommandIds.shift();
      }
    }

    pb.seq += 1;
    pb.updatedAt = now;
    pb.currentTime = clampedTime;
    if (payload.playbackRate !== undefined) {
      pb.playbackRate = payload.playbackRate;
    }

    if (command === 'play') {
      pb.isPlaying = true;
    } else if (command === 'pause') {
      pb.isPlaying = false;
    }
    // 'seek' and 'rate' preserve current pb.isPlaying

    pb.lastActorId = participant.id;
    pb.lastActorName = participant.displayName;
    pb.lastCommand = command;

    return {
      roomCode: room.code,
      playback: this.getProjectedPlayback(room, now),
    };
  }

  addChatMessage(socketId, text) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return { error: 'You must join a room before sending messages.' };

    const { room, participant } = ctx;
    const message = {
      id: crypto.randomUUID(),
      senderId: participant.id,
      senderName: participant.displayName,
      senderRole: participant.role,
      text,
      timestamp: Date.now(),
    };

    room.chatHistory.push(message);
    if (room.chatHistory.length > ROOM_CONSTRAINTS.MAX_CHAT_HISTORY) {
      room.chatHistory.shift();
    }

    return {
      roomCode: room.code,
      message,
    };
  }

  updateVoiceState(socketId, updates) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return { error: 'Not in a room.' };
    const { room, participant } = ctx;

    if (typeof updates.voiceActive === 'boolean') {
      participant.voiceActive = updates.voiceActive;
      if (!updates.voiceActive) {
        participant.voiceMuted = false;
      }
    }
    if (typeof updates.voiceMuted === 'boolean') {
      participant.voiceMuted = updates.voiceMuted;
    }

    return {
      roomCode: room.code,
      participant: this.serializeParticipant(participant),
    };
  }

  kickGuest(hostSocketId, targetParticipantId = null) {
    const ctx = this.getParticipantContext(hostSocketId);
    if (!ctx) return { error: 'Not in a room.' };
    const { room, participant } = ctx;

    if (participant.role !== ROLES.HOST) {
      return { error: 'Only the host can remove a guest.' };
    }

    const guest = targetParticipantId
      ? room.participants.get(targetParticipantId)
      : Array.from(room.participants.values()).find((p) => p.role === ROLES.GUEST);
    if (!guest || guest.role !== ROLES.GUEST) {
      return { error: 'Guest not found in the room.' };
    }

    if (guest.cleanupTimer) {
      clearTimeout(guest.cleanupTimer);
      guest.cleanupTimer = null;
    }

    const guestSocketId = guest.socketId;
    if (guestSocketId) {
      this.socketIndex.delete(guestSocketId);
    }
    room.participants.delete(guest.id);

    return {
      roomCode: room.code,
      kickedParticipant: this.serializeParticipant(guest),
      kickedSocketId: guestSocketId,
    };
  }

  closeRoom(hostSocketId) {
    const ctx = this.getParticipantContext(hostSocketId);
    if (!ctx) return { error: 'Not in a room.' };
    const { room, participant } = ctx;

    if (participant.role !== ROLES.HOST) {
      return { error: 'Only the host can close the room.' };
    }

    return this.deleteRoom(room.code, 'Host closed the watch room.');
  }

  leaveRoom(socketId) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return null;
    const { room, participant } = ctx;

    if (participant.role === ROLES.HOST) {
      return this.deleteRoom(room.code, 'Host left and ended the watch party.');
    }

    if (participant.cleanupTimer) {
      clearTimeout(participant.cleanupTimer);
      participant.cleanupTimer = null;
    }
    this.socketIndex.delete(socketId);
    room.participants.delete(participant.id);

    return {
      action: 'guest_left',
      roomCode: room.code,
      participant: this.serializeParticipant(participant),
    };
  }

  handleDisconnect(socketId, onGraceExpired) {
    const ctx = this.getParticipantContext(socketId);
    if (!ctx) return null;

    const { room, participant } = ctx;
    // Only mark offline if this socket is still the active socket for the participant
    if (participant.socketId !== socketId) {
      this.socketIndex.delete(socketId);
      return null;
    }

    this.socketIndex.delete(socketId);
    participant.online = false;
    participant.disconnectedAt = Date.now();
    participant.voiceActive = false;
    participant.streamStatus = STREAM_STATUS.RECONNECTING;

    if (participant.cleanupTimer) {
      clearTimeout(participant.cleanupTimer);
    }

    participant.cleanupTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(room.code);
      if (!currentRoom) return;
      const currentParticipant = currentRoom.participants.get(participant.id);
      if (!currentParticipant || currentParticipant.online) return;

      if (currentParticipant.role === ROLES.HOST) {
        const result = this.deleteRoom(
          room.code,
          'Host disconnected and did not return in time.'
        );
        if (onGraceExpired && result) {
          onGraceExpired({ type: 'room_closed', ...result });
        }
      } else {
        currentRoom.participants.delete(currentParticipant.id);
        if (onGraceExpired) {
          onGraceExpired({
            type: 'guest_expired',
            roomCode: room.code,
            participant: this.serializeParticipant(currentParticipant),
          });
        }
      }
    }, this.reconnectGraceMs);

    return {
      roomCode: room.code,
      participant: this.serializeParticipant(participant),
    };
  }

  deleteRoom(code, reason) {
    const room = this.rooms.get(code);
    if (!room) return null;

    const peerSocketIds = [];
    for (const p of room.participants.values()) {
      if (p.cleanupTimer) {
        clearTimeout(p.cleanupTimer);
        p.cleanupTimer = null;
      }
      if (p.socketId) {
        this.socketIndex.delete(p.socketId);
        peerSocketIds.push(p.socketId);
      }
    }

    this.rooms.delete(code);

    return {
      action: 'room_closed',
      roomCode: code,
      reason,
      socketIds: peerSocketIds,
    };
  }

  destroy() {
    for (const room of this.rooms.values()) {
      for (const p of room.participants.values()) {
        if (p.cleanupTimer) {
          clearTimeout(p.cleanupTimer);
          p.cleanupTimer = null;
        }
      }
    }
    this.rooms.clear();
    this.socketIndex.clear();
  }
}
