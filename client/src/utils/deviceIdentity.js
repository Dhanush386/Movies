const STORAGE_KEY = 'cinesync_device_id';
const COOKIE_KEY = 'cinesync_did';
const IDB_NAME = 'cinesync_device_store';
const IDB_STORE = 'meta';

let cachedHeadersPromise = null;

function randomHex(byteCount = 32) {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    const seed = Date.now();
    for (let i = 0; i < byteCount; i += 1) {
      bytes[i] = (seed + i * 37) & 0xff;
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input) {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const data = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
    } catch {
      // Fallback below
    }
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.codePointAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function readCookieDeviceId() {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE_KEY}=`));
  return match ? decodeURIComponent(match.split('=')[1] || '') : '';
}

function writeCookieDeviceId(id) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${COOKIE_KEY}=${encodeURIComponent(
      id
    )}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore restricted cookie environments
  }
}

function readIdbDeviceId() {
  if (typeof indexedDB === 'undefined') return Promise.resolve('');
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(IDB_STORE, 'readonly');
          const getReq = tx.objectStore(IDB_STORE).get(STORAGE_KEY);
          getReq.onsuccess = () => resolve(typeof getReq.result === 'string' ? getReq.result : '');
          getReq.onerror = () => resolve('');
        } catch {
          resolve('');
        }
      };
      req.onerror = () => resolve('');
    } catch {
      resolve('');
    }
  });
}

function writeIdbDeviceId(id) {
  if (typeof indexedDB === 'undefined') return;
  try {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(id, STORAGE_KEY);
      } catch {
        // Ignore
      }
    };
  } catch {
    // Ignore
  }
}

async function getOrCreatePersistentDeviceId() {
  let lsId = '';
  try {
    lsId = localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    // Ignore
  }

  const cookieId = readCookieDeviceId();
  const idbId = lsId || cookieId ? '' : await readIdbDeviceId();
  const validHex = (v) => typeof v === 'string' && /^[a-f0-9]{16,128}$/i.test(v);

  const chosen = [lsId, cookieId, idbId].find(validHex) || randomHex(32);

  try {
    localStorage.setItem(STORAGE_KEY, chosen);
  } catch {
    // Ignore
  }
  writeCookieDeviceId(chosen);
  writeIdbDeviceId(chosen);

  return chosen;
}

function getWebGlRenderer() {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return '';
    const vendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '';
    const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '';
    return `${vendor}|${renderer}`;
  } catch {
    return '';
  }
}

function detectOsLabel(ua) {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone/iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac/i.test(ua)) return 'Mac';
  return 'Desktop';
}

function detectBrowserLabel(ua) {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/Chrome|CriOS/i.test(ua)) return 'Chrome';
  if (/Safari/i.test(ua)) return 'Safari';
  if (/Firefox/i.test(ua)) return 'Firefox';
  return 'Browser';
}

export function detectDeviceLabel() {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';
  return `${detectOsLabel(ua)} ${detectBrowserLabel(ua)}`;
}

async function computeFingerprintHash() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return sha256Hex('ssr-device');
  }

  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  const signals = [
    navigator.userAgent || '',
    navigator.platform || '',
    navigator.language || '',
    `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    String(window.devicePixelRatio || 1),
    String(navigator.hardwareConcurrency || 0),
    String(navigator.deviceMemory || 0),
    String(navigator.maxTouchPoints || 0),
    tz,
    getWebGlRenderer(),
  ].join('||');

  return sha256Hex(signals);
}

export async function getDeviceHeaders() {
  if (!cachedHeadersPromise) {
    cachedHeadersPromise = (async () => {
      const [deviceId, fingerprintHash] = await Promise.all([
        getOrCreatePersistentDeviceId(),
        computeFingerprintHash(),
      ]);
      return {
        'X-Device-Id': deviceId,
        'X-Device-Fingerprint': fingerprintHash,
        'X-Device-Label': detectDeviceLabel(),
      };
    })();
  }
  return cachedHeadersPromise;
}
