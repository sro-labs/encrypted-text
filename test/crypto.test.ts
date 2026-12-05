import { describe, it, expect } from 'vitest';
import { encryptBuffer, decryptBuffer } from '../src/crypto/encryption';
import { deriveKey, DEFAULT_KDF_PARAMS } from '../src/crypto/keyDerivation';
import { generateSalt, generateIv } from '../src/crypto/secureRandom';
import { SafeError } from '../src/types';

const FAST_PARAMS = { n: 1024, r: 8, p: 1, keyLen: 32 }; // weak, test-only, for speed

describe('encryptBuffer / decryptBuffer round trip', () => {
  it('decrypts exactly what was encrypted (ASCII)', () => {
    const key = Buffer.alloc(32, 7);
    const iv = generateIv();
    const { ciphertext, authTag } = encryptBuffer(Buffer.from('hello world'), key, iv);
    const plain = decryptBuffer(ciphertext, key, iv, authTag);
    expect(plain.toString('utf8')).toBe('hello world');
  });

  it('round-trips Unicode text', () => {
    const key = Buffer.alloc(32, 1);
    const iv = generateIv();
    const text = 'héllo 世界 🔐 emoji test';
    const { ciphertext, authTag } = encryptBuffer(Buffer.from(text, 'utf8'), key, iv);
    const plain = decryptBuffer(ciphertext, key, iv, authTag);
    expect(plain.toString('utf8')).toBe(text);
  });

  it('round-trips empty plaintext', () => {
    const key = Buffer.alloc(32, 2);
    const iv = generateIv();
    const { ciphertext, authTag } = encryptBuffer(Buffer.alloc(0), key, iv);
    const plain = decryptBuffer(ciphertext, key, iv, authTag);
    expect(plain.length).toBe(0);
  });

  it('round-trips large plaintext (2MB)', () => {
    const key = Buffer.alloc(32, 3);
    const iv = generateIv();
    const big = Buffer.alloc(2 * 1024 * 1024, 65);
    const { ciphertext, authTag } = encryptBuffer(big, key, iv);
    const plain = decryptBuffer(ciphertext, key, iv, authTag);
    expect(plain.equals(big)).toBe(true);
  });

  it('rejects wrong key with a generic SafeError', () => {
    const key = Buffer.alloc(32, 4);
    const wrongKey = Buffer.alloc(32, 9);
    const iv = generateIv();
    const { ciphertext, authTag } = encryptBuffer(Buffer.from('secret'), key, iv);
    expect(() => decryptBuffer(ciphertext, wrongKey, iv, authTag)).toThrow(SafeError);
    expect(() => decryptBuffer(ciphertext, wrongKey, iv, authTag)).toThrow('Unable to decrypt file.');
  });

  it('rejects tampered ciphertext', () => {
    const key = Buffer.alloc(32, 5);
    const iv = generateIv();
    const { ciphertext, authTag } = encryptBuffer(Buffer.from('secret'), key, iv);
    const tampered = Buffer.from(ciphertext);
    tampered[0] ^= 0xff;
    expect(() => decryptBuffer(tampered, key, iv, authTag)).toThrow(SafeError);
  });

  it('rejects tampered authentication tag', () => {
    const key = Buffer.alloc(32, 6);
    const iv = generateIv();
    const { ciphertext, authTag } = encryptBuffer(Buffer.from('secret'), key, iv);
    const tampered = Buffer.from(authTag);
    tampered[0] ^= 0xff;
    expect(() => decryptBuffer(ciphertext, key, iv, tampered)).toThrow(SafeError);
  });

  it('rejects tampered/mismatched IV', () => {
    const key = Buffer.alloc(32, 8);
    const iv = generateIv();
    const otherIv = generateIv();
    const { ciphertext, authTag } = encryptBuffer(Buffer.from('secret'), key, iv);
    expect(() => decryptBuffer(ciphertext, key, otherIv, authTag)).toThrow(SafeError);
  });

  it('rejects a malformed (too short) auth tag', () => {
    const key = Buffer.alloc(32, 1);
    const iv = generateIv();
    expect(() => decryptBuffer(Buffer.from('x'), key, iv, Buffer.alloc(4))).toThrow(SafeError);
  });

  it('generateIv never produces the same bytes across many calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      seen.add(generateIv().toString('hex'));
    }
    expect(seen.size).toBe(500);
  });
});

describe('deriveKey', () => {
  it('is deterministic for the same inputs', async () => {
    const salt = generateSalt();
    const k1 = await deriveKey('secret', '1234', salt, FAST_PARAMS);
    const k2 = await deriveKey('secret', '1234', salt, FAST_PARAMS);
    expect(k1.equals(k2)).toBe(true);
  });

  it('produces different keys for different PINs (same secret)', async () => {
    const salt = generateSalt();
    const k1 = await deriveKey('secret', '1234', salt, FAST_PARAMS);
    const k2 = await deriveKey('secret', '9999', salt, FAST_PARAMS);
    expect(k1.equals(k2)).toBe(false);
  });

  it('produces different keys for different secret keys (same PIN)', async () => {
    const salt = generateSalt();
    const k1 = await deriveKey('secretA', '1234', salt, FAST_PARAMS);
    const k2 = await deriveKey('secretB', '1234', salt, FAST_PARAMS);
    expect(k1.equals(k2)).toBe(false);
  });

  it('produces different keys for different salts', async () => {
    const k1 = await deriveKey('secret', '1234', generateSalt(), FAST_PARAMS);
    const k2 = await deriveKey('secret', '1234', generateSalt(), FAST_PARAMS);
    expect(k1.equals(k2)).toBe(false);
  });

  it('returns a key of the requested length', async () => {
    const key = await deriveKey('secret', '1234', generateSalt(), DEFAULT_KDF_PARAMS);
    expect(key.length).toBe(32);
  });
});
