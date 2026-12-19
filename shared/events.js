export const SOCKET_EVENTS = {
  // Room management
  ROOM_CREATE: 'room:create',
  ROOM_CREATED: 'room:created',
  ROOM_JOIN: 'room:join',
  ROOM_JOINED: 'room:joined',
  ROOM_REJOIN: 'room:rejoin',
  ROOM_LEAVE: 'room:leave',
  ROOM_CLOSE: 'room:close',
  ROOM_CLOSED: 'room:closed',
  ROOM_KICK: 'room:kick',
  ROOM_KICKED: 'room:kicked',
  ROOM_ERROR: 'room:error',
  ROOM_PARTICIPANT_JOINED: 'room:participant-joined',
  ROOM_PARTICIPANT_LEFT: 'room:participant-left',
  ROOM_PARTICIPANT_UPDATED: 'room:participant-updated',
  ROOM_SETTINGS_UPDATE: 'room:settings-update',
  ROOM_SETTINGS_UPDATED: 'room:settings-updated',

  // Movie WebRTC signaling
  WEBRTC_OFFER: 'webrtc:offer',
  WEBRTC_ANSWER: 'webrtc:answer',
  WEBRTC_ICE_CANDIDATE: 'webrtc:ice-candidate',
  WEBRTC_REQUEST_OFFER: 'webrtc:request-offer',
  WEBRTC_STREAM_STATE: 'webrtc:stream-state',

  // Playback synchronization
  PLAYBACK_PLAY: 'playback:play',
  PLAYBACK_PAUSE: 'playback:pause',
  PLAYBACK_SEEK: 'playback:seek',
  PLAYBACK_SYNC: 'playback:sync',
  PLAYBACK_STATE: 'playback:state',
  PLAYBACK_RATE: 'playback:rate',

  // Live chat
  CHAT_SEND: 'chat:send',
  CHAT_RECEIVE: 'chat:receive',
  CHAT_HISTORY: 'chat:history',
  CHAT_SEEN: 'chat:seen',
  CHAT_E2EE_KEY_REQUEST: 'chat:e2ee-key-request',
  CHAT_E2EE_KEY_SHARE: 'chat:e2ee-key-share',

  // Voice calling WebRTC signaling
  VOICE_OFFER: 'voice:offer',
  VOICE_ANSWER: 'voice:answer',
  VOICE_ICE_CANDIDATE: 'voice:ice-candidate',
  VOICE_MUTE_STATE: 'voice:mute-state',
  VOICE_CALL_STATE: 'voice:call-state',
};

export const ROOM_CONSTRAINTS = {
  CODE_LENGTH: 6,
  CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  CODE_REGEX: /^[A-Z0-9]{6}$/,
  DEFAULT_MAX_PARTICIPANTS: 6,
  MIN_PARTICIPANTS: 2,
  MAX_PARTICIPANTS: 10,
  MAX_DISPLAY_NAME_LENGTH: 32,
  MIN_DISPLAY_NAME_LENGTH: 1,
  MAX_CHAT_LENGTH: 500,
  MAX_ENCRYPTED_CHAT_LENGTH: 2800,
  MAX_CHAT_HISTORY: 100,
  MAX_MOVIE_TITLE_LENGTH: 160,
  RECONNECT_GRACE_MS: 5 * 60 * 1000, // 5 minutes grace for mobile network switches
};

export const ROLES = {
  HOST: 'host',
  GUEST: 'guest',
};

export const STREAM_STATUS = {
  IDLE: 'idle',
  LOADING: 'loading',
  WAITING_FOR_GUEST: 'waiting_for_guest',
  CONNECTING: 'connecting',
  WAITING_FOR_HOST: 'waiting_for_host',
  STREAMING: 'streaming',
  BUFFERING: 'buffering',
  RECONNECTING: 'reconnecting',
  FAILED: 'failed',
};

export const QUOTA_LIMITS = {
  FREE_MOVIES_PER_MONTH: 3,
};

export const PRICING_PLANS = [
  {
    id: 'pack_5',
    name: '5 Movie Passes',
    description: 'Watch 5 extra movies anytime (never expire)',
    credits: 5,
    days: 0,
    priceInr: 49,
    priceUsdCents: 199,
    badge: 'Starter',
  },
  {
    id: 'pack_15',
    name: '15 Movie Passes',
    description: 'Watch 15 extra movies anytime (best value per movie)',
    credits: 15,
    days: 0,
    priceInr: 99,
    priceUsdCents: 399,
    badge: 'Best Value',
  },
  {
    id: 'monthly_unlimited',
    name: '30-Day Unlimited Pass',
    description: 'Unlimited watch parties for 30 days',
    credits: 0,
    days: 30,
    priceInr: 149,
    priceUsdCents: 499,
    badge: 'Unlimited',
  },
];
