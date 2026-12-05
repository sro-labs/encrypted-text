import { EncryptedFileHeader, EncryptedPayload, SafeError } from '../types';

/**
 * Binary container layout (versioned, extensible):
 *
 *   [4 bytes] magic       "ENX1"
 *   [4 bytes] headerLen   big-endian uint32
 *   [N bytes] header      UTF-8 JSON (EncryptedFileHeader) — extensible metadata
 *   [16 bytes] authTag    AES-GCM authentication tag
 *   [rest]    ciphertext
 *
 * Keeping metadata as length-prefixed JSON (rather than hardcoded binary
 * offsets) lets future versions add fields — key rotation markers,
 * alternate KDFs/algorithms, multi-recipient wrapping — without breaking
 * readers of older files, as long as `version` is checked and understood.
 */
const MAGIC = Buffer.from('ENX1', 'ascii');
const AUTH_TAG_LENGTH = 16;
export const CURRENT_VERSION = 1;
export const SUPPORTED_ALGORITHMS = ['aes-256-gcm'] as const;
export const SUPPORTED_KDFS = ['scrypt'] as const;

export function serialize(payload: EncryptedPayload): Buffer {
  const headerJson = Buffer.from(JSON.stringify(payload.header), 'utf8');
  const headerLen = Buffer.alloc(4);
  headerLen.writeUInt32BE(headerJson.length, 0);
  return Buffer.concat([MAGIC, headerLen, headerJson, payload.authTag, payload.ciphertext]);
}

export function parse(bytes: Buffer): EncryptedPayload {
  if (bytes.length < MAGIC.length + 4) {
    throw new SafeError('Encrypted file format is invalid.');
  }
  if (!bytes.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new SafeError('Encrypted file format is invalid.');
  }
  const headerLen = bytes.readUInt32BE(MAGIC.length);
  const headerStart = MAGIC.length + 4;
  const headerEnd = headerStart + headerLen;
  if (headerLen <= 0 || headerLen > 64 * 1024 || bytes.length < headerEnd + AUTH_TAG_LENGTH) {
    throw new SafeError('Encrypted file is corrupted or has been modified.');
  }

  let header: EncryptedFileHeader;
  try {
    header = JSON.parse(bytes.subarray(headerStart, headerEnd).toString('utf8'));
  } catch {
    throw new SafeError('Encrypted file format is invalid.');
  }
  validateHeader(header);

  const authTag = bytes.subarray(headerEnd, headerEnd + AUTH_TAG_LENGTH);
  const ciphertext = bytes.subarray(headerEnd + AUTH_TAG_LENGTH);
  return { header, authTag: Buffer.from(authTag), ciphertext: Buffer.from(ciphertext) };
}

function validateHeader(header: EncryptedFileHeader): void {
  if (!header || typeof header !== 'object') {
    throw new SafeError('Encrypted file format is invalid.');
  }
  if (header.version !== CURRENT_VERSION) {
    throw new SafeError('Encrypted file format is invalid.');
  }
  if (!SUPPORTED_ALGORITHMS.includes(header.algorithm)) {
    throw new SafeError('Encrypted file format is invalid.');
  }
  if (!SUPPORTED_KDFS.includes(header.kdf)) {
    throw new SafeError('Encrypted file format is invalid.');
  }
  const { kdfParams, saltBase64, ivBase64 } = header;
  if (!kdfParams || !saltBase64 || !ivBase64) {
    throw new SafeError('Encrypted file format is invalid.');
  }
  if (
    !Number.isInteger(kdfParams.n) || kdfParams.n <= 0 ||
    !Number.isInteger(kdfParams.r) || kdfParams.r <= 0 ||
    !Number.isInteger(kdfParams.p) || kdfParams.p <= 0 ||
    !Number.isInteger(kdfParams.keyLen) || kdfParams.keyLen !== 32
  ) {
    throw new SafeError('Encrypted file format is invalid.');
  }
}

/** True if the bytes at least look like one of our encrypted containers. */
export function looksEncrypted(bytes: Buffer): boolean {
  return bytes.length >= MAGIC.length && bytes.subarray(0, MAGIC.length).equals(MAGIC);
}
