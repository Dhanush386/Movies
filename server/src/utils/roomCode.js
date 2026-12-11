import crypto from 'node:crypto';
import { ROOM_CONSTRAINTS } from '../../../shared/events.js';

/**
 * Generates a cryptographically secure random 6-character room code
 * using an unambiguous uppercase alphanumeric alphabet.
 */
export function generateUniqueRoomCode(existingRooms) {
  const { CODE_LENGTH, CODE_ALPHABET } = ROOM_CONSTRAINTS;
  const maxAttempts = 50;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) {
      const idx = crypto.randomInt(0, CODE_ALPHABET.length);
      code += CODE_ALPHABET[idx];
    }
    if (!existingRooms.has(code)) {
      return code;
    }
  }

  throw new Error('Unable to allocate a unique room code. Please try again.');
}

export function generateSecureToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}
