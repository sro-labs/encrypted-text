import { scrypt as scryptCallback } from 'crypto';
import { promisify } from 'util';
import { KdfParams } from '../types';

const scrypt = promisify(scryptCallback) as (
  password: string | Buffer,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number }
) => Promise<Buffer>;

/**
 * Default scrypt parameters (OWASP-recommended floor for interactive use).
 * N=2^15 costs ~25-60ms on typical hardware and ~32MB memory.
 */
export const DEFAULT_KDF_PARAMS: KdfParams = {
  n: 32768,
  r: 8,
  p: 1,
  keyLen: 32, // 256-bit key for AES-256-GCM
};

/**
 * Combines the user's persisted secret key with their per-operation PIN,
 * then runs scrypt to derive a 256-bit AES key. Combining two independent
 * secrets means compromise of only one (e.g. a leaked SecretStorage value,
 * or a shoulder-surfed PIN) is insufficient to decrypt the file.
 */
export async function deriveKey(
  secretKey: string,
  pin: string,
  salt: Buffer,
  params: KdfParams = DEFAULT_KDF_PARAMS
): Promise<Buffer> {
  const password = `${secretKey}\u0000${pin}`;
  const maxmem = 128 * params.n * params.r * 2; // generous ceiling for scrypt's internal check
  return scrypt(password, salt, params.keyLen, {
    N: params.n,
    r: params.r,
    p: params.p,
    maxmem,
  });
}
