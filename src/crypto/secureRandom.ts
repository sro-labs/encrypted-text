import { randomBytes } from 'crypto';

/** 16-byte cryptographically secure salt for KDF. */
export function generateSalt(): Buffer {
  return randomBytes(16);
}

/** 12-byte nonce/IV for AES-256-GCM (NIST-recommended length). Never reuse. */
export function generateIv(): Buffer {
  return randomBytes(12);
}
