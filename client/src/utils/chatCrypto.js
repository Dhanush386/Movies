/**
 * CineSync End-to-End Encryption (E2EE) Utility
 * Uses native Web Crypto API (AES-256-GCM + ECDH P-256 + SHA-256) with zero extra dependencies.
 *
 * Envelope format transmitted over Socket.IO / Supabase Realtime / DB:
 *   e2ee:v1:<12-byte-iv-base64url>:<ciphertext+tag-base64url>
 *
 * Plaintext messages are NEVER sent over the network or stored on the server when E2EE is active.
 */

export const E2EE_PREFIX = 'e2ee:v1:';
const ENVELOPE_REGEX = /^e2ee:v1:([A-Za-z0-9_-]{16}):([A-Za-z0-9_-]+)$/;
const SESSION_KEY_PREFIX = 'cinesync_e2ee_key_';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function isWebCryptoAvailable() {
  return Boolean(
    typeof globalThis !== 'undefined' &&
      globalThis.crypto?.subtle &&
      typeof globalThis.crypto.getRandomValues === 'function'
  );
}

export function isEncryptedEnvelope(text) {
  return typeof text === 'string' && text.startsWith(E2EE_PREFIX);
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(binary, 'binary').toString('base64');
  let result = base64.replaceAll('+', '-').replaceAll('/', '_');
  while (result.endsWith('=')) {
    result = result.slice(0, -1);
  }
  return result;
}

function base64UrlToBytes(str) {
  const normalized = str.replaceAll('-', '+').replaceAll('_', '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary =
    typeof atob === 'function'
      ? atob(padded)
      : Buffer.from(padded, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.codePointAt(i);
  }
  return bytes;
}

export function generateRoomKeyBase64() {
  if (!isWebCryptoAvailable()) return null;
  const raw = new Uint8Array(32); // 256-bit AES key
  globalThis.crypto.getRandomValues(raw);
  return bytesToBase64Url(raw);
}

export async function importRoomKey(keyBase64) {
  if (!isWebCryptoAvailable() || !keyBase64 || typeof keyBase64 !== 'string') {
    return null;
  }
  const raw = base64UrlToBytes(keyBase64);
  if (raw.byteLength !== 32) {
    throw new Error('Invalid room encryption key length.');
  }
  return globalThis.crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function getKeyFingerprint(keyBase64) {
  if (!isWebCryptoAvailable() || !keyBase64) return '';
  try {
    const raw = base64UrlToBytes(keyBase64);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', raw);
    const bytes = new Uint8Array(digest).slice(0, 4);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
  } catch {
    return '';
  }
}

function buildAad(roomCode) {
  return encoder.encode(`cinesync:${String(roomCode || '').trim().toUpperCase()}`);
}

export async function encryptChatText(plaintext, cryptoKey, roomCode) {
  if (!cryptoKey) {
    throw new Error('Encryption key is not ready yet.');
  }
  const iv = new Uint8Array(12); // 96-bit recommended GCM nonce
  globalThis.crypto.getRandomValues(iv);

  const encrypted = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildAad(roomCode),
      tagLength: 128,
    },
    cryptoKey,
    encoder.encode(plaintext)
  );

  return `${E2EE_PREFIX}${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptChatText(envelope, cryptoKey, roomCode) {
  if (!isEncryptedEnvelope(envelope)) {
    return {
      text: envelope,
      encrypted: false,
      decrypted: true,
    };
  }

  if (!cryptoKey) {
    return {
      text: 'Encrypted message (waiting for room key...)',
      encrypted: true,
      decrypted: false,
    };
  }

  const match = ENVELOPE_REGEX.exec(envelope);
  if (!match) {
    return {
      text: 'Unable to verify encrypted message format.',
      encrypted: true,
      decrypted: false,
    };
  }

  try {
    const iv = base64UrlToBytes(match[1]);
    const ciphertext = base64UrlToBytes(match[2]);
    const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: buildAad(roomCode),
        tagLength: 128,
      },
      cryptoKey,
      ciphertext
    );
    return {
      text: decoder.decode(decryptedBuffer),
      encrypted: true,
      decrypted: true,
    };
  } catch {
    return {
      text: 'Unable to decrypt message with current room key.',
      encrypted: true,
      decrypted: false,
    };
  }
}

// Ephemeral ECDH P-256 key exchange (for guests who join via 6-char code without #key= link)
export async function generateEcdhKeyPair() {
  if (!isWebCryptoAvailable()) return null;
  return globalThis.crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true,
    ['deriveKey']
  );
}

export async function exportPublicKeyJwk(publicKey) {
  return globalThis.crypto.subtle.exportKey('jwk', publicKey);
}

export async function importPeerPublicKeyJwk(jwk) {
  return globalThis.crypto.subtle.importKey(
    'jwk',
    jwk,
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    false,
    []
  );
}

export async function deriveSharedWrappingKey(privateKey, peerPublicKey) {
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'ECDH',
      public: peerPublicKey,
    },
    privateKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function wrapRoomKeyWithSharedKey(roomKeyBase64, sharedKey, roomCode) {
  return encryptChatText(roomKeyBase64, sharedKey, roomCode);
}

export async function unwrapRoomKeyWithSharedKey(wrappedEnvelope, sharedKey, roomCode) {
  const result = await decryptChatText(wrappedEnvelope, sharedKey, roomCode);
  if (!result.decrypted) {
    throw new Error('Failed to decrypt shared room key.');
  }
  return result.text;
}

// URL hash fragment helpers (#key= is never sent to HTTP servers)
export function extractKeyFromHash(hashString = '') {
  if (!hashString || typeof hashString !== 'string') return null;
  const cleaned = hashString.startsWith('#') ? hashString.slice(1) : hashString;
  const params = new URLSearchParams(cleaned);
  const key = params.get('key');
  if (!key || !/^[A-Za-z0-9_-]{42,44}$/.test(key)) return null;
  return key;
}

export function buildInviteUrlWithKey(origin, roomCode, roomKeyBase64) {
  const base = `${origin}/join/${roomCode}`;
  return roomKeyBase64 ? `${base}#key=${encodeURIComponent(roomKeyBase64)}` : base;
}

// SessionStorage persistence for page refreshes and mobile network switches
export function saveRoomKey(roomCode, roomKeyBase64) {
  if (!roomCode || !roomKeyBase64) return;
  try {
    sessionStorage.setItem(`${SESSION_KEY_PREFIX}${roomCode.toUpperCase()}`, roomKeyBase64);
  } catch {
    // Ignore restricted storage modes
  }
}

export function loadRoomKey(roomCode) {
  if (!roomCode) return null;
  try {
    return sessionStorage.getItem(`${SESSION_KEY_PREFIX}${roomCode.toUpperCase()}`) || null;
  } catch {
    return null;
  }
}

export function clearRoomKey(roomCode) {
  if (!roomCode) return;
  try {
    sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${roomCode.toUpperCase()}`);
  } catch {
    // Ignore
  }
}
