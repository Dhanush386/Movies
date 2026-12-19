import { describe, expect, it } from 'vitest';
import { generateRoomKeyBase64 } from '../utils/chatCrypto';
import {
  decryptAudioFrameBuffer,
  deriveVoiceFrameKey,
  encryptAudioFrameBuffer,
  hasMagicHeader,
} from '../utils/voiceE2ee';

describe('CineSync Voice Call Auto-E2EE (voiceE2ee)', () => {
  it('encrypts and decrypts encoded Opus audio frames with AES-256-GCM', async () => {
    const roomKeyB64 = generateRoomKeyBase64();
    const voiceKey = await deriveVoiceFrameKey(roomKeyB64, 'K7M2P9');

    const rawFrame = new Uint8Array([0x78, 0x9c, 0x01, 0x02, 0x03, 0x04, 0xaa, 0xbb]);
    const encryptedBuf = await encryptAudioFrameBuffer(rawFrame.buffer, voiceKey);
    const encryptedBytes = new Uint8Array(encryptedBuf);

    expect(hasMagicHeader(encryptedBytes)).toBe(true);
    expect(encryptedBytes.byteLength).toBeGreaterThan(rawFrame.byteLength + 16);

    const decryptedBuf = await decryptAudioFrameBuffer(encryptedBuf, voiceKey);
    expect(new Uint8Array(decryptedBuf)).toEqual(rawFrame);
  });

  it('rejects decryption with a wrong room key or wrong room code', async () => {
    const keyA = await deriveVoiceFrameKey(generateRoomKeyBase64(), 'ROOM01');
    const keyB = await deriveVoiceFrameKey(generateRoomKeyBase64(), 'ROOM01');
    const keyOtherRoom = await deriveVoiceFrameKey(generateRoomKeyBase64(), 'ROOM02');

    const rawFrame = new Uint8Array([10, 20, 30, 40, 50]);
    const encryptedBuf = await encryptAudioFrameBuffer(rawFrame.buffer, keyA);

    await expect(decryptAudioFrameBuffer(encryptedBuf, keyB)).rejects.toThrow();
    await expect(decryptAudioFrameBuffer(encryptedBuf, keyOtherRoom)).rejects.toThrow();
  });

  it('passes through frames without CSV1 magic header cleanly', async () => {
    const voiceKey = await deriveVoiceFrameKey(generateRoomKeyBase64(), 'ROOM01');
    const plainFrame = new Uint8Array([1, 2, 3, 4]);
    const out = await decryptAudioFrameBuffer(plainFrame.buffer, voiceKey);
    expect(new Uint8Array(out)).toEqual(plainFrame);
  });
});
