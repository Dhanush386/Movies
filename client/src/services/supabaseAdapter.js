import { SOCKET_EVENTS } from '@shared/events';
import {
  getSupabaseClient,
  isSupabaseClientConfigured,
} from './supabaseClient';
import { getDeviceHeaders } from '../utils/deviceIdentity';

export { isSupabaseClientConfigured };

const BROADCAST_EVENTS = [
  SOCKET_EVENTS.ROOM_PARTICIPANT_JOINED,
  SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED,
  SOCKET_EVENTS.ROOM_PARTICIPANT_LEFT,
  SOCKET_EVENTS.ROOM_SETTINGS_UPDATED,
  SOCKET_EVENTS.ROOM_CLOSED,
  SOCKET_EVENTS.ROOM_KICKED,
  SOCKET_EVENTS.PLAYBACK_STATE,
  SOCKET_EVENTS.PLAYBACK_SYNC,
  SOCKET_EVENTS.CHAT_RECEIVE,
  SOCKET_EVENTS.CHAT_SEEN,
  SOCKET_EVENTS.CHAT_E2EE_KEY_REQUEST,
  SOCKET_EVENTS.CHAT_E2EE_KEY_SHARE,
  SOCKET_EVENTS.WEBRTC_OFFER,
  SOCKET_EVENTS.WEBRTC_ANSWER,
  SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE,
  SOCKET_EVENTS.WEBRTC_REQUEST_OFFER,
  SOCKET_EVENTS.VOICE_OFFER,
  SOCKET_EVENTS.VOICE_ANSWER,
  SOCKET_EVENTS.VOICE_ICE_CANDIDATE,
  SOCKET_EVENTS.VOICE_CALL_STATE,
];

const DIRECT_BROADCAST_EVENTS = new Set([
  SOCKET_EVENTS.WEBRTC_OFFER,
  SOCKET_EVENTS.WEBRTC_ANSWER,
  SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE,
  SOCKET_EVENTS.WEBRTC_REQUEST_OFFER,
  SOCKET_EVENTS.VOICE_OFFER,
  SOCKET_EVENTS.VOICE_ANSWER,
  SOCKET_EVENTS.VOICE_ICE_CANDIDATE,
  SOCKET_EVENTS.CHAT_SEEN,
  SOCKET_EVENTS.CHAT_E2EE_KEY_REQUEST,
  SOCKET_EVENTS.CHAT_E2EE_KEY_SHARE,
]);

const PLAYBACK_COMMAND_MAP = {
  [SOCKET_EVENTS.PLAYBACK_PLAY]: 'play',
  [SOCKET_EVENTS.PLAYBACK_PAUSE]: 'pause',
  [SOCKET_EVENTS.PLAYBACK_SEEK]: 'seek',
  [SOCKET_EVENTS.PLAYBACK_RATE]: 'rate',
};

export class SupabaseRealtimeAdapter {
  listeners = new Map();
  channel = null;
  connected = false;
  roomCode = null;
  participantId = null;
  participantToken = null;

  constructor(apiBaseUrl = '') {
    let base = apiBaseUrl;
    while (base.endsWith('/')) {
      base = base.slice(0, -1);
    }
    this.apiBaseUrl = base;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(fn);
  }

  off(event, fn) {
    const set = this.listeners.get(event);
    if (set) set.delete(fn);
  }

  dispatch(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[CineSync Adapter] Handler error for ${event}:`, err);
      }
    }
  }

  connect() {
    if (!this.connected) {
      this.connected = true;
      queueMicrotask(() => this.dispatch('connect'));
    }
    return this;
  }

  disconnect() {
    void this.unsubscribeChannel();
    if (this.connected) {
      this.connected = false;
      this.dispatch('disconnect');
    }
  }

  async unsubscribeChannel() {
    if (this.channel) {
      try {
        const supabase = getSupabaseClient();
        await supabase.removeChannel(this.channel);
      } catch {
        // Ignore cleanup errors
      }
      this.channel = null;
    }
    this.roomCode = null;
    this.participantId = null;
    this.participantToken = null;
  }

  async subscribeToRoom(roomCode, participantId, participantToken) {
    if (this.channel && this.roomCode === roomCode) {
      this.participantId = participantId;
      this.participantToken = participantToken;
      return;
    }

    await this.unsubscribeChannel();

    this.roomCode = roomCode;
    this.participantId = participantId;
    this.participantToken = participantToken;

    const supabase = getSupabaseClient();
    const channel = supabase.channel(`room:${roomCode}`, {
      config: {
        broadcast: { self: false },
      },
    });

    for (const eventName of BROADCAST_EVENTS) {
      channel.on('broadcast', { event: eventName }, ({ payload }) => {
        if (
          payload?.targetParticipantId &&
          payload.targetParticipantId !== this.participantId
        ) {
          return;
        }
        this.dispatch(eventName, payload);
      });
    }

    await new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve();
        }
      }, 4000);

      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.connected = true;
          this.dispatch('connect');
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve();
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.connected = false;
          this.dispatch('disconnect');
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve();
          }
        }
      });
    });

    this.channel = channel;
  }

  async getAuthAndDeviceHeaders() {
    const headers = { ...(await getDeviceHeaders()) };
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    return headers;
  }

  buildSafeApiUrl(path) {
    if (
      typeof path !== 'string' ||
      !/^\/api\/[a-zA-Z0-9/_?&=%.-]*$/.test(path) ||
      path.includes('..')
    ) {
      throw new Error('Invalid API path');
    }
    return `${this.apiBaseUrl}${path}`;
  }

  async apiPost(path, body) {
    const authHeaders = await this.getAuthAndDeviceHeaders();
    const res = await fetch(this.buildSafeApiUrl(path), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return {
        ok: false,
        error: data?.error || `Request failed (${res.status})`,
        code: data?.code,
        usage: data?.usage,
      };
    }
    return { ok: true, ...data };
  }

  async apiGetPlaybackSync(roomCode, participantToken) {
    const authHeaders = await this.getAuthAndDeviceHeaders();
    const params = new URLSearchParams({
      roomCode: String(roomCode),
      participantToken: String(participantToken),
    });
    const res = await fetch(`${this.apiBaseUrl}/api/playback/sync?${params.toString()}`, {
      headers: authHeaders,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return { ok: false, error: data?.error || `Request failed (${res.status})` };
    }
    return { ok: true, ...data };
  }

  async emitRoomEntry(endpoint, dispatchEvent, payload, emitErrorOnFail = true) {
    const res = await this.apiPost(endpoint, payload);
    if (res.ok) {
      await this.subscribeToRoom(
        res.room.code,
        res.participant.id,
        res.participantToken
      );
      this.dispatch(dispatchEvent, res);
    } else if (emitErrorOnFail) {
      this.dispatch(SOCKET_EVENTS.ROOM_ERROR, {
        message: res.error,
        code: res.code,
      });
    }
    return res;
  }

  async handlePlaybackOrChatEmit(event, payload) {
    const playbackCmd = PLAYBACK_COMMAND_MAP[event];
    if (playbackCmd) {
      const res = await this.apiPost('/api/playback', {
        roomCode: this.roomCode,
        participantToken: this.participantToken,
        command: playbackCmd,
        ...payload,
      });
      if (res.ok && res.playback) {
        this.dispatch(SOCKET_EVENTS.PLAYBACK_STATE, res.playback);
      } else if (!res.ok) {
        this.dispatch(SOCKET_EVENTS.ROOM_ERROR, { message: res.error });
      }
      return res;
    }

    if (event === SOCKET_EVENTS.PLAYBACK_SYNC) {
      if (!this.roomCode || !this.participantToken) return { ok: false };
      const res = await this.apiGetPlaybackSync(this.roomCode, this.participantToken);
      if (res.ok && res.playback) {
        this.dispatch(SOCKET_EVENTS.PLAYBACK_SYNC, res.playback);
      }
      return res;
    }

    if (event === SOCKET_EVENTS.CHAT_SEND) {
      const res = await this.apiPost('/api/chat', {
        roomCode: this.roomCode,
        participantToken: this.participantToken,
        text: payload.text,
      });
      if (res.ok && res.message) {
        this.dispatch(SOCKET_EVENTS.CHAT_RECEIVE, res.message);
      } else if (!res.ok) {
        this.dispatch(SOCKET_EVENTS.ROOM_ERROR, { message: res.error });
      }
      return res;
    }

    return null;
  }

  async emit(event, payload, ack) {
    const safePayload = payload || {};
    const finish = (res) => {
      if (typeof ack === 'function') ack(res);
    };

    try {
      if (DIRECT_BROADCAST_EVENTS.has(event)) {
        if (this.channel) {
          await this.channel.send({
            type: 'broadcast',
            event,
            payload: { ...safePayload, fromParticipantId: this.participantId },
          });
        }
        return finish({ ok: true });
      }

      if (event === SOCKET_EVENTS.ROOM_CREATE) {
        return finish(await this.emitRoomEntry('/api/rooms/create', SOCKET_EVENTS.ROOM_CREATED, safePayload));
      }
      if (event === SOCKET_EVENTS.ROOM_JOIN) {
        return finish(await this.emitRoomEntry('/api/rooms/join', SOCKET_EVENTS.ROOM_JOINED, safePayload));
      }
      if (event === SOCKET_EVENTS.ROOM_REJOIN) {
        return finish(await this.emitRoomEntry('/api/rooms/rejoin', SOCKET_EVENTS.ROOM_JOINED, safePayload, false));
      }

      if (event === SOCKET_EVENTS.ROOM_LEAVE || event === SOCKET_EVENTS.ROOM_CLOSE) {
        const endpoint = event === SOCKET_EVENTS.ROOM_LEAVE ? '/api/rooms/leave' : '/api/rooms/close';
        const res = await this.apiPost(endpoint, {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
        });
        await this.unsubscribeChannel();
        return finish(res);
      }

      const roomPostMap = {
        [SOCKET_EVENTS.ROOM_KICK]: '/api/rooms/kick',
        [SOCKET_EVENTS.ROOM_SETTINGS_UPDATE]: '/api/rooms/settings',
        [SOCKET_EVENTS.WEBRTC_STREAM_STATE]: '/api/rooms/stream-state',
        [SOCKET_EVENTS.VOICE_CALL_STATE]: '/api/voice/state',
        [SOCKET_EVENTS.VOICE_MUTE_STATE]: '/api/voice/state',
      };
      if (roomPostMap[event]) {
        const body =
          event === SOCKET_EVENTS.ROOM_KICK
            ? { roomCode: this.roomCode, participantToken: this.participantToken }
            : { roomCode: this.roomCode, participantToken: this.participantToken, ...safePayload };
        return finish(await this.apiPost(roomPostMap[event], body));
      }

      const handled = await this.handlePlaybackOrChatEmit(event, safePayload);
      if (handled) return finish(handled);

      return finish({ ok: false, error: `Unsupported event: ${event}` });
    } catch (err) {
      return finish({ ok: false, error: err?.message || 'Network error.' });
    }
  }
}
