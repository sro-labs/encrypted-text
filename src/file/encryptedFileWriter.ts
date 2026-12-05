import { serialize, CURRENT_VERSION } from './encryptedFileFormat';
import { atomicWrite } from './atomicWriter';
import { generateSalt, generateIv } from '../crypto/secureRandom';
import { deriveKey, DEFAULT_KDF_PARAMS } from '../crypto/keyDerivation';
import { encryptBuffer } from '../crypto/encryption';
import { EncryptedFileHeader, SafeError } from '../types';

/**
 * Encrypts `plaintext` and atomically writes it to `filePath`.
 * A fresh salt + IV is generated on every call — including re-saves of an
 * existing file — so nonces are never reused even across edits of the same
 * file.
 */
export async function writeEncryptedFile(filePath: string, plaintext: string, secretKey: string, pin: string): Promise<void> {
  const salt = generateSalt();
  const iv = generateIv();
  const key = await deriveKey(secretKey, pin, salt, DEFAULT_KDF_PARAMS);

  let ciphertext: Buffer;
  let authTag: Buffer;
  try {
    const result = encryptBuffer(Buffer.from(plaintext, 'utf8'), key, iv);
    ciphertext = result.ciphertext;
    authTag = result.authTag;
  } catch {
    // Encryption failed before any disk I/O happened — existing file is untouched.
    throw new SafeError('Unable to save encrypted file.');
  }

  const header: EncryptedFileHeader = {
    version: CURRENT_VERSION,
    algorithm: 'aes-256-gcm',
    kdf: 'scrypt',
    kdfParams: DEFAULT_KDF_PARAMS,
    saltBase64: salt.toString('base64'),
    ivBase64: iv.toString('base64'),
  };

  const bytes = serialize({ header, authTag, ciphertext });
  await atomicWrite(filePath, bytes); // only touches disk once ciphertext is ready
}
