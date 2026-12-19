import { ROOM_CONSTRAINTS, STREAM_STATUS } from '../../../shared/events.js';

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;

export function sanitizeText(value) {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS_REGEX, '').trim();
}

export function validateDisplayName(rawName) {
  const name = sanitizeText(rawName);
  if (name.length < ROOM_CONSTRAINTS.MIN_DISPLAY_NAME_LENGTH) {
    return { valid: false, error: 'Display name is required.' };
  }
  if (name.length > ROOM_CONSTRAINTS.MAX_DISPLAY_NAME_LENGTH) {
    return {
      valid: false,
      error: `Display name must be ${ROOM_CONSTRAINTS.MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, value: name };
}

export function validateRoomCode(rawCode) {
  if (typeof rawCode !== 'string') {
    return { valid: false, error: 'Room code must be a 6-character string.' };
  }
  const code = rawCode.trim().toUpperCase();
  if (!ROOM_CONSTRAINTS.CODE_REGEX.test(code)) {
    return {
      valid: false,
      error: 'Room code must be exactly 6 letters or numbers.',
    };
  }
  return { valid: true, value: code };
}

const E2EE_CHAT_REGEX = /^e2ee:v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]+$/;

export function validateChatMessage(rawMessage) {
  if (typeof rawMessage !== 'string') {
    return { valid: false, error: 'Message must be text.' };
  }
  const trimmed = rawMessage.trim();
  if (trimmed.startsWith('e2ee:v1:')) {
    if (trimmed.length > ROOM_CONSTRAINTS.MAX_ENCRYPTED_CHAT_LENGTH) {
      return {
        valid: false,
        error: 'Encrypted message payload exceeds maximum allowed size.',
      };
    }
    if (!E2EE_CHAT_REGEX.test(trimmed)) {
      return {
        valid: false,
        error: 'Malformed encrypted message envelope.',
      };
    }
    return { valid: true, value: trimmed };
  }
  const message = rawMessage.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  if (!message) {
    return { valid: false, error: 'Message cannot be empty.' };
  }
  if (message.length > ROOM_CONSTRAINTS.MAX_CHAT_LENGTH) {
    return {
      valid: false,
      error: `Message cannot exceed ${ROOM_CONSTRAINTS.MAX_CHAT_LENGTH} characters.`,
    };
  }
  return { valid: true, value: message };
}

export function validatePlaybackPayload(payload = {}) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid playback payload.' };
  }

  const time = payload.currentTime;
  if (typeof time !== 'number' || !Number.isFinite(time) || time < 0 || time > 86400) {
    return { valid: false, error: 'Invalid playback timestamp.' };
  }

  let playbackRate = 1;
  if (payload.playbackRate !== undefined) {
    if (
      typeof payload.playbackRate !== 'number' ||
      !Number.isFinite(payload.playbackRate) ||
      payload.playbackRate < 0.25 ||
      payload.playbackRate > 2.5
    ) {
      return { valid: false, error: 'Invalid playback rate.' };
    }
    playbackRate = payload.playbackRate;
  }

  const commandId =
    typeof payload.commandId === 'string' ? payload.commandId.slice(0, 64) : undefined;

  return {
    valid: true,
    value: {
      currentTime: time,
      playbackRate,
      commandId,
    },
  };
}

export function validateSdpPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid SDP payload.' };
  }
  const { description } = payload;
  if (
    !description ||
    typeof description !== 'object' ||
    !['offer', 'answer'].includes(description.type) ||
    typeof description.sdp !== 'string' ||
    description.sdp.length === 0 ||
    description.sdp.length > 65536
  ) {
    return { valid: false, error: 'Malformed WebRTC session description.' };
  }

  return {
    valid: true,
    value: {
      type: description.type,
      sdp: description.sdp,
    },
  };
}

export function validateIceCandidatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid ICE candidate payload.' };
  }
  const { candidate } = payload;
  if (candidate === null) {
    return { valid: true, value: null };
  }
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    typeof candidate.candidate !== 'string' ||
    candidate.candidate.length > 4096
  ) {
    return { valid: false, error: 'Malformed ICE candidate.' };
  }

  return {
    valid: true,
    value: {
      candidate: candidate.candidate,
      sdpMid: typeof candidate.sdpMid === 'string' ? candidate.sdpMid : null,
      sdpMLineIndex:
        typeof candidate.sdpMLineIndex === 'number' && Number.isInteger(candidate.sdpMLineIndex)
          ? candidate.sdpMLineIndex
          : null,
      usernameFragment:
        typeof candidate.usernameFragment === 'string' ? candidate.usernameFragment : undefined,
    },
  };
}

const VALID_STREAM_STATUSES = new Set(Object.values(STREAM_STATUS));

export function validateStreamStatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid stream state payload.' };
  }

  const result = {};
  if (payload.status !== undefined) {
    if (!VALID_STREAM_STATUSES.has(payload.status)) {
      return { valid: false, error: 'Invalid stream status.' };
    }
    result.status = payload.status;
  }

  if (payload.movieTitle !== undefined) {
    const title = sanitizeText(payload.movieTitle).slice(0, ROOM_CONSTRAINTS.MAX_MOVIE_TITLE_LENGTH);
    result.movieTitle = title;
  }

  if (payload.movieDuration !== undefined) {
    if (
      typeof payload.movieDuration !== 'number' ||
      !Number.isFinite(payload.movieDuration) ||
      payload.movieDuration < 0
    ) {
      return { valid: false, error: 'Invalid movie duration.' };
    }
    result.movieDuration = payload.movieDuration;
  }

  if (payload.movieReady !== undefined) {
    result.movieReady = Boolean(payload.movieReady);
  }

  return { valid: true, value: result };
}

export function validateMaxParticipants(rawMax) {
  if (rawMax === undefined || rawMax === null || rawMax === '') {
    return { valid: true, value: ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS };
  }
  const parsed =
    typeof rawMax === 'number' ? rawMax : Number.parseInt(String(rawMax), 10);
  if (
    !Number.isInteger(parsed) ||
    parsed < ROOM_CONSTRAINTS.MIN_PARTICIPANTS ||
    parsed > ROOM_CONSTRAINTS.MAX_PARTICIPANTS
  ) {
    return {
      valid: false,
      error: `Room capacity must be an integer between ${ROOM_CONSTRAINTS.MIN_PARTICIPANTS} and ${ROOM_CONSTRAINTS.MAX_PARTICIPANTS}.`,
    };
  }
  return { valid: true, value: parsed };
}

export function validateRoomSettingsPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid room settings payload.' };
  }
  if (typeof payload.guestCanControlPlayback !== 'boolean') {
    return {
      valid: false,
      error: 'guestCanControlPlayback must be a boolean.',
    };
  }
  return {
    valid: true,
    value: { guestCanControlPlayback: payload.guestCanControlPlayback },
  };
}

export function validateVoiceStatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Invalid voice state payload.' };
  }
  const hasActive = typeof payload.active === 'boolean';
  const hasMuted = typeof payload.muted === 'boolean';
  if (!hasActive && !hasMuted) {
    return { valid: false, error: 'Provide active or muted boolean state.' };
  }
  return {
    valid: true,
    value: {
      active: hasActive ? payload.active : undefined,
      muted: hasMuted ? payload.muted : undefined,
    },
  };
}
