/**
 * CineSync Voice Call Auto-E2EE Utility
 * Adds application-layer AES-256-GCM frame encryption on top of WebRTC's built-in DTLS-SRTP
 * using a dedicated voice subkey derived from the room's 256-bit zero-knowledge key.
 *
 * Frame layout:
 *   [4 bytes magic: 'C','S','V','1'] [12 bytes random IV] [AES-256-GCM ciphertext + 16-byte tag]
 *
 * Supports:
 *   - Chromium (Desktop & Android Chrome / Edge): createEncodedStreams()
 *   - Safari / Firefox: RTCRtpScriptTransform via /workers/voiceE2eeWorker.js
 *   - Graceful fallback to built-in WebRTC DTLS-SRTP on unsupported browsers
 */

const MAGIC = new Uint8Array([0x43, 0x53, 0x56, 0x31]); // 'CSV1'
const IV_LENGTH = 12;
const HEADER_LENGTH = MAGIC.length + IV_LENGTH; // 16 bytes
const encoder = new TextEncoder();

function base64UrlToBytes(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary =
    typeof atob === 'function'
      ? atob(padded)
      : Buffer.from(padded, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isVoiceE2eeCryptoAvailable() {
  return Boolean(
    typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      globalThis.crypto.subtle &&
      typeof globalThis.crypto.getRandomValues === 'function'
  );
}

export function getVoiceE2eeCapabilities() {
  if (typeof window === 'undefined' || !isVoiceE2eeCryptoAvailable()) {
    return { supported: false, mode: 'dtls-srtp' };
  }
  if (typeof window.RTCRtpScriptTransform === 'function') {
    return { supported: true, mode: 'script-transform' };
  }
  if (
    typeof RTCRtpSender !== 'undefined' &&
    typeof RTCRtpSender.prototype?.createEncodedStreams === 'function'
  ) {
    return { supported: true, mode: 'encoded-streams' };
  }
  return { supported: false, mode: 'dtls-srtp' };
}

export function hasMagicHeader(bytes) {
  if (!bytes || bytes.byteLength < HEADER_LENGTH) return false;
  return (
    bytes[0] === MAGIC[0] &&
    bytes[1] === MAGIC[1] &&
    bytes[2] === MAGIC[2] &&
    bytes[3] === MAGIC[3]
  );
}

export async function deriveVoiceFrameKey(roomKeyBase64, roomCode) {
  if (!isVoiceE2eeCryptoAvailable() || !roomKeyBase64) return null;
  const rawRoomKey = base64UrlToBytes(roomKeyBase64);
  const domainPrefix = encoder.encode(
    `cinesync-voice-e2ee-v1:${String(roomCode || '').trim().toUpperCase()}:`
  );
  const material = new Uint8Array(domainPrefix.byteLength + rawRoomKey.byteLength);
  material.set(domainPrefix, 0);
  material.set(rawRoomKey, domainPrefix.byteLength);

  const hash = await globalThis.crypto.subtle.digest('SHA-256', material);
  return globalThis.crypto.subtle.importKey(
    'raw',
    hash,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptAudioFrameBuffer(arrayBuffer, cryptoKey) {
  const input = new Uint8Array(arrayBuffer);
  if (!cryptoKey || input.byteLength === 0) return arrayBuffer;

  const iv = new Uint8Array(IV_LENGTH);
  globalThis.crypto.getRandomValues(iv);

  const ciphertextBuffer = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      tagLength: 128,
    },
    cryptoKey,
    input
  );
  const ciphertext = new Uint8Array(ciphertextBuffer);
  const output = new Uint8Array(HEADER_LENGTH + ciphertext.byteLength);
  output.set(MAGIC, 0);
  output.set(iv, MAGIC.length);
  output.set(ciphertext, HEADER_LENGTH);
  return output.buffer;
}

export async function decryptAudioFrameBuffer(arrayBuffer, cryptoKey) {
  const input = new Uint8Array(arrayBuffer);
  if (!cryptoKey || !hasMagicHeader(input)) {
    return arrayBuffer;
  }

  const iv = input.subarray(MAGIC.length, HEADER_LENGTH);
  const ciphertext = input.subarray(HEADER_LENGTH);
  const plaintextBuffer = await globalThis.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      tagLength: 128,
    },
    cryptoKey,
    ciphertext
  );
  return plaintextBuffer;
}

export function attachEncodedStreamsTransform(transceiverMember, operation, keyRef) {
  if (!transceiverMember || typeof transceiverMember.createEncodedStreams !== 'function') {
    return false;
  }
  if (transceiverMember._cinesyncE2eeAttached) return true;

  try {
    const streams = transceiverMember.createEncodedStreams();
    const transformer = new TransformStream({
      async transform(encodedFrame, controller) {
        try {
          const activeKey = keyRef?.current;
          if (!activeKey) {
            controller.enqueue(encodedFrame);
            return;
          }
          if (operation === 'encrypt') {
            encodedFrame.data = await encryptAudioFrameBuffer(encodedFrame.data, activeKey);
          } else {
            const raw = new Uint8Array(encodedFrame.data);
            if (!hasMagicHeader(raw)) {
              controller.enqueue(encodedFrame);
              return;
            }
            encodedFrame.data = await decryptAudioFrameBuffer(encodedFrame.data, activeKey);
          }
          controller.enqueue(encodedFrame);
        } catch {
          // Drop corrupted/wrong-key encrypted frames rather than emitting static noise
        }
      },
    });

    streams.readable.pipeThrough(transformer).pipeTo(streams.writable).catch(() => {});
    transceiverMember._cinesyncE2eeAttached = true;
    return true;
  } catch {
    return false;
  }
}

export function createVoiceE2eeWorker() {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  try {
    return new Worker('/workers/voiceE2eeWorker.js');
  } catch {
    return null;
  }
}
