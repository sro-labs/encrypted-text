import * as fs from 'fs/promises';
import { parse } from './encryptedFileFormat';
import { deriveKey } from '../crypto/keyDerivation';
import { decryptBuffer } from '../crypto/encryption';
import { SafeError } from '../types';

/**
 * Reads, authenticates and decrypts an .enc file on disk.
 * Returns plaintext ONLY in memory — never writes it anywhere.
 */
export async function readEncryptedFile(filePath: string, secretKey: string, pin: string): Promise<string> {
  let bytes: Buffer;
  try {
    bytes = await fs.readFile(filePath);
  } catch {
    throw new SafeError('Unable to open encrypted file.');
  }

  const payload = parse(bytes); // throws SafeError on malformed/corrupted input
  const salt = Buffer.from(payload.header.saltBase64, 'base64');
  const iv = Buffer.from(payload.header.ivBase64, 'base64');
  const key = await deriveKey(secretKey, pin, salt, payload.header.kdfParams);

  const plaintextBuf = decryptBuffer(payload.ciphertext, key, iv, payload.authTag);
  return plaintextBuf.toString('utf8');
}
