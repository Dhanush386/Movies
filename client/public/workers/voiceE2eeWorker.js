/* global self, crypto, atob, TextEncoder, TransformStream */
/**
 * CineSync Voice Call E2EE Worker (RTCRtpScriptTransform)
 * Used automatically by Safari and Firefox for frame-level AES-256-GCM audio encryption.
 */

const MAGIC = new Uint8Array([0x43, 0x53, 0x56, 0x31]); // 'CSV1'
const IV_LENGTH = 12;
const HEADER_LENGTH = MAGIC.length + IV_LENGTH;
const encoder = new TextEncoder();

function base64UrlToBytes(str) {
  const normalized = str.replaceAll('-', '+').replaceAll('_', '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.codePointAt(i);
  }
  return bytes;
}

function hasMagicHeader(bytes) {
  if (!bytes || bytes.byteLength < HEADER_LENGTH) return false;
  return (
    bytes[0] === MAGIC[0] &&
    bytes[1] === MAGIC[1] &&
    bytes[2] === MAGIC[2] &&
    bytes[3] === MAGIC[3]
  );
}

async function deriveVoiceFrameKey(roomKeyBase64, roomCode) {
  if (!roomKeyBase64) return null;
  const rawRoomKey = base64UrlToBytes(roomKeyBase64);
  const domainPrefix = encoder.encode(
    `cinesync-voice-e2ee-v1:${String(roomCode || '').trim().toUpperCase()}:`
  );
  const material = new Uint8Array(domainPrefix.byteLength + rawRoomKey.byteLength);
  material.set(domainPrefix, 0);
  material.set(rawRoomKey, domainPrefix.byteLength);
  const hash = await crypto.subtle.digest('SHA-256', material);
  return crypto.subtle.importKey(
    'raw',
    hash,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

self.onrtctransform = (event) => {
  const { transformer } = event;
  const { operation, roomKeyBase64, roomCode } = transformer.options || {};
  const keyPromise = deriveVoiceFrameKey(roomKeyBase64, roomCode);

  const transformStream = new TransformStream({
    async transform(encodedFrame, controller) {
      try {
        const key = await keyPromise;
        if (!key || !encodedFrame.data || encodedFrame.data.byteLength === 0) {
          controller.enqueue(encodedFrame);
          return;
        }
        if (operation === 'encrypt') {
          const iv = new Uint8Array(IV_LENGTH);
          crypto.getRandomValues(iv);
          const ctBuffer = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv, tagLength: 128 },
            key,
            encodedFrame.data
          );
          const ct = new Uint8Array(ctBuffer);
          const out = new Uint8Array(HEADER_LENGTH + ct.byteLength);
          out.set(MAGIC, 0);
          out.set(iv, MAGIC.length);
          out.set(ct, HEADER_LENGTH);
          encodedFrame.data = out.buffer;
        } else {
          const input = new Uint8Array(encodedFrame.data);
          if (!hasMagicHeader(input)) {
            controller.enqueue(encodedFrame);
            return;
          }
          const iv = input.subarray(MAGIC.length, HEADER_LENGTH);
          const ct = input.subarray(HEADER_LENGTH);
          encodedFrame.data = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv, tagLength: 128 },
            key,
            ct
          );
        }
        controller.enqueue(encodedFrame);
      } catch {
        // Drop unreadable encrypted frames silently instead of playing static
      }
    },
  });

  transformer.readable.pipeThrough(transformStream).pipeTo(transformer.writable).catch(() => {});
};
