import { describe, expect, it } from 'vitest';
import { validateChatMessage } from '../src/utils/validation.js';
import { ROOM_CONSTRAINTS } from '../../shared/events.js';

describe('Server E2EE chat envelope validation', () => {
  it('accepts valid AES-256-GCM e2ee:v1 envelopes up to MAX_ENCRYPTED_CHAT_LENGTH', () => {
    const iv = 'ABCDEFGHIJKLMNOP'; // 16 base64url chars (12 bytes)
    const ct = 'a'.repeat(800);
    const envelope = `e2ee:v1:${iv}:${ct}`;
    const res = validateChatMessage(envelope);
    expect(res.valid).toBe(true);
    expect(res.value).toBe(envelope);
  });

  it('rejects malformed e2ee:v1 envelopes', () => {
    expect(validateChatMessage('e2ee:v1:short:abc').valid).toBe(false);
    expect(validateChatMessage('e2ee:v1:ABCDEFGHIJKLMNOP:bad!chars').valid).toBe(false);
    expect(validateChatMessage('e2ee:v1:ABCDEFGHIJKLMNOP:').valid).toBe(false);
  });

  it('rejects oversized encrypted envelopes', () => {
    const iv = 'ABCDEFGHIJKLMNOP';
    const ct = 'a'.repeat(ROOM_CONSTRAINTS.MAX_ENCRYPTED_CHAT_LENGTH);
    const res = validateChatMessage(`e2ee:v1:${iv}:${ct}`);
    expect(res.valid).toBe(false);
  });
});
