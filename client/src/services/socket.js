import { io } from 'socket.io-client';
import {
  isSupabaseClientConfigured,
  SupabaseRealtimeAdapter,
} from './supabaseAdapter';

const DEFAULT_SERVER_URL = import.meta.env.VITE_SERVER_URL || '';

let transportInstance = null;

export function getServerBaseUrl() {
  if (DEFAULT_SERVER_URL) {
    return DEFAULT_SERVER_URL.replace(/\/$/, '');
  }
  // When VITE_SERVER_URL is omitted (Vercel same-origin /api/* or local Vite proxy), use relative URLs
  return '';
}

export function getSocket() {
  if (!transportInstance) {
    const url = getServerBaseUrl();
    if (isSupabaseClientConfigured()) {
      transportInstance = new SupabaseRealtimeAdapter(url);
    } else {
      transportInstance = io(url || undefined, {
        autoConnect: false,
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 15000,
      });
    }
  }
  return transportInstance;
}

export function connectSocket() {
  const socket = getSocket();
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function disconnectSocket() {
  if (transportInstance?.connected) {
    transportInstance.disconnect();
  }
}

export function emitWithAck(event, payload, timeoutMs = 10000) {
  const socket = connectSocket();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Server did not respond in time. Please check your connection.'));
      }
    }, timeoutMs);

    socket.emit(event, payload, (response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (response?.ok === false) {
        const err = new Error(response.error || 'Request failed.');
        err.code = response.code;
        reject(err);
      } else {
        resolve(response);
      }
    });
  });
}

export async function fetchRoomStatus(roomCode) {
  const safeCode = String(roomCode || '').trim();
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(safeCode)) {
    return { ok: false, status: 400, data: { error: 'Invalid room code.' } };
  }
  const base = getServerBaseUrl();
  const res = await fetch(`${base}/api/rooms/${encodeURIComponent(safeCode)}/status`);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
