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

export class SupabaseRealtimeAdapter {
  constructor(apiBaseUrl = '') {
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
    this.listeners = new Map();
    this.channel = null;
    this.connected = false;
    this.roomCode = null;
    this.participantId = null;
    this.participantToken = null;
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
    this.unsubscribeChannel();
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

  async apiPost(path, body) {
    const authHeaders = await this.getAuthAndDeviceHeaders();
    const res = await fetch(`${this.apiBaseUrl}${path}`, {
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

  async apiGet(path) {
    const authHeaders = await this.getAuthAndDeviceHeaders();
    const res = await fetch(`${this.apiBaseUrl}${path}`, {
      headers: authHeaders,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return { ok: false, error: data?.error || `Request failed (${res.status})` };
    }
    return { ok: true, ...data };
  }

  async emit(event, payload = {}, ack) {
    const finish = (res) => {
      if (typeof ack === 'function') ack(res);
    };

    try {
      // Peer-to-peer WebRTC & Voice signaling over Supabase Realtime WebSocket Broadcast
      if (
        event === SOCKET_EVENTS.WEBRTC_OFFER ||
        event === SOCKET_EVENTS.WEBRTC_ANSWER ||
        event === SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE ||
        event === SOCKET_EVENTS.WEBRTC_REQUEST_OFFER ||
        event === SOCKET_EVENTS.VOICE_OFFER ||
        event === SOCKET_EVENTS.VOICE_ANSWER ||
        event === SOCKET_EVENTS.VOICE_ICE_CANDIDATE ||
        event === SOCKET_EVENTS.CHAT_SEEN ||
        event === SOCKET_EVENTS.CHAT_E2EE_KEY_REQUEST ||
        event === SOCKET_EVENTS.CHAT_E2EE_KEY_SHARE
      ) {
        if (this.channel) {
          await this.channel.send({
            type: 'broadcast',
            event,
            payload: { ...payload, fromParticipantId: this.participantId },
          });
        }
        return finish({ ok: true });
      }

      if (event === SOCKET_EVENTS.ROOM_CREATE) {
        const res = await this.apiPost('/api/rooms/create', payload);
        if (res.ok) {
          await this.subscribeToRoom(
            res.room.code,
            res.participant.id,
            res.participantToken
          );
          this.dispatch(SOCKET_EVENTS.ROOM_CREATED, res);
        } else {
          this.dispatch(SOCKET_EVENTS.ROOM_ERROR, {
            message: res.error,
            code: res.code,
          });
        }
        return finish(res);
      }

      if (event === SOCKET_EVENTS.ROOM_JOIN) {
        const res = await this.apiPost('/api/rooms/join', payload);
        if (res.ok) {
          await this.subscribeToRoom(
            res.room.code,
            res.participant.id,
            res.participantToken
          );
          this.dispatch(SOCKET_EVENTS.ROOM_JOINED, res);
        } else {
          this.dispatch(SOCKET_EVENTS.ROOM_ERROR, {
            message: res.error,
            code: res.code,
          });
        }
        return finish(res);
      }

      if (event === SOCKET_EVENTS.ROOM_REJOIN) {
        const res = await this.apiPost('/api/rooms/rejoin', payload);
        if (res.ok) {
          await this.subscribeToRoom(
            res.room.code,
            res.participant.id,
            res.participantToken
          );
          this.dispatch(SOCKET_EVENTS.ROOM_JOINED, res);
        }
        return finish(res);
      }

      if (event === SOCKET_EVENTS.ROOM_LEAVE) {
        const res = await this.apiPost('/api/rooms/leave', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
        });
        await this.unsubscribeChannel();
        return finish(res);
      }

      if (event === SOCKET_EVENTS.ROOM_CLOSE) {
        const res = await this.apiPost('/api/rooms/close', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
        });
        await this.unsubscribeChannel();
        return finish(res);
      }

      if (event === SOCKET_EVENTS.ROOM_KICK) {
        const res = await this.apiPost('/api/rooms/kick', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
        });
        return finish(res);
      }

      if (event === SOCKET_EVENTS.ROOM_SETTINGS_UPDATE) {
        const res = await this.apiPost('/api/rooms/settings', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
          ...payload,
        });
        return finish(res);
      }

      if (event === SOCKET_EVENTS.WEBRTC_STREAM_STATE) {
        const res = await this.apiPost('/api/rooms/stream-state', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
          ...payload,
        });
        return finish(res);
      }

      if (
        event === SOCKET_EVENTS.PLAYBACK_PLAY ||
        event === SOCKET_EVENTS.PLAYBACK_PAUSE ||
        event === SOCKET_EVENTS.PLAYBACK_SEEK ||
        event === SOCKET_EVENTS.PLAYBACK_RATE
      ) {
        const commandMap = {
          [SOCKET_EVENTS.PLAYBACK_PLAY]: 'play',
          [SOCKET_EVENTS.PLAYBACK_PAUSE]: 'pause',
          [SOCKET_EVENTS.PLAYBACK_SEEK]: 'seek',
          [SOCKET_EVENTS.PLAYBACK_RATE]: 'rate',
        };
        const res = await this.apiPost('/api/playback', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
          command: commandMap[event],
          ...payload,
        });
        if (res.ok && res.playback) {
          this.dispatch(SOCKET_EVENTS.PLAYBACK_STATE, res.playback);
        } else if (!res.ok) {
          this.dispatch(SOCKET_EVENTS.ROOM_ERROR, { message: res.error });
        }
        return finish(res);
      }

      if (event === SOCKET_EVENTS.PLAYBACK_SYNC) {
        if (!this.roomCode || !this.participantToken) {
          return finish({ ok: false });
        }
        const res = await this.apiGet(
          `/api/playback/sync?roomCode=${encodeURIComponent(
            this.roomCode
          )}&participantToken=${encodeURIComponent(this.participantToken)}`
        );
        if (res.ok && res.playback) {
          this.dispatch(SOCKET_EVENTS.PLAYBACK_SYNC, res.playback);
        }
        return finish(res);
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
        return finish(res);
      }

      if (
        event === SOCKET_EVENTS.VOICE_CALL_STATE ||
        event === SOCKET_EVENTS.VOICE_MUTE_STATE
      ) {
        const res = await this.apiPost('/api/voice/state', {
          roomCode: this.roomCode,
          participantToken: this.participantToken,
          ...payload,
        });
        return finish(res);
      }

      return finish({ ok: false, error: `Unsupported event: ${event}` });
    } catch (err) {
      return finish({ ok: false, error: err?.message || 'Network error.' });
    }
  }
}
