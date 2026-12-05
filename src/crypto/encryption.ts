import { createCipheriv, createDecipheriv } from 'crypto';
import { SafeError } from '../types';

const ALGORITHM = 'aes-256-gcm';
const AUTH_TAG_LENGTH = 16;

export interface RawEncryptResult {
  ciphertext: Buffer;
  authTag: Buffer;
}

/** Encrypts UTF-8 plaintext with AES-256-GCM. Caller supplies a fresh, unique IV. */
export function encryptBuffer(plaintext: Buffer, key: Buffer, iv: Buffer): RawEncryptResult {
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { ciphertext, authTag };
}

/**
 * Decrypts and authenticates ciphertext. Throws a single generic SafeError on
 * ANY failure (wrong key, wrong IV, tampered ciphertext, tampered tag) so
 * callers cannot distinguish failure reasons — this prevents oracle attacks
 * and avoids leaking whether the PIN or the secret key was wrong.
 */
export function decryptBuffer(ciphertext: Buffer, key: Buffer, iv: Buffer, authTag: Buffer): Buffer {
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new SafeError('Unable to decrypt file.');
  }
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    // GCM tag verification failure throws here — deliberately swallowed and
    // re-thrown as a generic error (see doc comment above).
    throw new SafeError('Unable to decrypt file.');
  }
}
