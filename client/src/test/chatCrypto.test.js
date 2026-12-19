import { describe, expect, it } from 'vitest';
import {
  buildInviteUrlWithKey,
  decryptChatText,
  deriveSharedWrappingKey,
  encryptChatText,
  exportPublicKeyJwk,
  extractKeyFromHash,
  generateEcdhKeyPair,
  generateRoomKeyBase64,
  getKeyFingerprint,
  importPeerPublicKeyJwk,
  importRoomKey,
  isEncryptedEnvelope,
  unwrapRoomKeyWithSharedKey,
  wrapRoomKeyWithSharedKey,
} from '../utils/chatCrypto';

describe('CineSync End-to-End Encryption (chatCrypto)', () => {
  it('encrypts and decrypts messages with AES-256-GCM and fresh random IVs', async () => {
    const keyB64 = generateRoomKeyBase64();
    const key = await importRoomKey(keyB64);

    const plaintext = 'Meet at 00:42:18! 🍿🎬';
    const env1 = await encryptChatText(plaintext, key, 'AB12CD');
    const env2 = await encryptChatText(plaintext, key, 'AB12CD');

    expect(isEncryptedEnvelope(env1)).toBe(true);
    expect(env1).not.toContain('Meet');
    expect(env1).not.toEqual(env2); // fresh IV every message

    const dec1 = await decryptChatText(env1, key, 'AB12CD');
    const dec2 = await decryptChatText(env2, key, 'AB12CD');

    expect(dec1).toEqual({ text: plaintext, encrypted: true, decrypted: true });
    expect(dec2).toEqual({ text: plaintext, encrypted: true, decrypted: true });
  });

  it('rejects decryption with a wrong key or wrong room code (AAD)', async () => {
    const keyA = await importRoomKey(generateRoomKeyBase64());
    const keyB = await importRoomKey(generateRoomKeyBase64());

    const envelope = await encryptChatText('Private watch room note', keyA, 'ROOM01');

    const wrongKeyResult = await decryptChatText(envelope, keyB, 'ROOM01');
    expect(wrongKeyResult.encrypted).toBe(true);
    expect(wrongKeyResult.decrypted).toBe(false);

    const wrongRoomResult = await decryptChatText(envelope, keyA, 'ROOM02');
    expect(wrongRoomResult.encrypted).toBe(true);
    expect(wrongRoomResult.decrypted).toBe(false);
  });

  it('rejects tampered ciphertexts via GCM auth tag', async () => {
    const key = await importRoomKey(generateRoomKeyBase64());
    const envelope = await encryptChatText('Do not tamper', key, 'SAFE99');
    const parts = envelope.split(':');
    const flippedLast = parts[3].endsWith('A') ? 'B' : 'A';
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3].slice(0, -1)}${flippedLast}`;

    const res = await decryptChatText(tampered, key, 'SAFE99');
    expect(res.encrypted).toBe(true);
    expect(res.decrypted).toBe(false);
  });

  it('performs ephemeral ECDH P-256 key wrap and unwrap cleanly', async () => {
    const roomKeyB64 = generateRoomKeyBase64();
    const hostPair = await generateEcdhKeyPair();
    const guestPair = await generateEcdhKeyPair();

    const guestPubJwk = await exportPublicKeyJwk(guestPair.publicKey);
    const hostPubJwk = await exportPublicKeyJwk(hostPair.publicKey);

    const hostImportedGuestPub = await importPeerPublicKeyJwk(guestPubJwk);
    const hostSharedKey = await deriveSharedWrappingKey(hostPair.privateKey, hostImportedGuestPub);
    const wrapped = await wrapRoomKeyWithSharedKey(roomKeyB64, hostSharedKey, 'SYNC24');

    expect(isEncryptedEnvelope(wrapped)).toBe(true);
    expect(wrapped).not.toContain(roomKeyB64);

    const guestImportedHostPub = await importPeerPublicKeyJwk(hostPubJwk);
    const guestSharedKey = await deriveSharedWrappingKey(guestPair.privateKey, guestImportedHostPub);
    const unwrapped = await unwrapRoomKeyWithSharedKey(wrapped, guestSharedKey, 'SYNC24');

    expect(unwrapped).toBe(roomKeyB64);
  });

  it('builds and parses invite URL fragments without server exposure', async () => {
    const keyB64 = generateRoomKeyBase64();
    const url = buildInviteUrlWithKey('https://movies-zeta-ashen.vercel.app', 'K7M2P9', keyB64);
    expect(url).toContain('/join/K7M2P9#key=');

    const hash = url.slice(url.indexOf('#'));
    expect(extractKeyFromHash(hash)).toBe(keyB64);

    const fp = await getKeyFingerprint(keyB64);
    expect(fp).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
});
