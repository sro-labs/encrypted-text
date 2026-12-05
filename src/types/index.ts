export interface KdfParams {
  n: number;
  r: number;
  p: number;
  keyLen: number;
}

export interface EncryptedFileHeader {
  version: number;
  algorithm: 'aes-256-gcm';
  kdf: 'scrypt';
  kdfParams: KdfParams;
  saltBase64: string;
  ivBase64: string;
}

export interface EncryptedPayload {
  header: EncryptedFileHeader;
  authTag: Buffer;
  ciphertext: Buffer;
}

/** Generic error that never carries secrets, plaintext, or crypto internals. */
export class SafeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SafeError';
  }
}
