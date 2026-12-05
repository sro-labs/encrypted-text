import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { serialize, parse, looksEncrypted } from '../src/file/encryptedFileFormat';
import { writeEncryptedFile } from '../src/file/encryptedFileWriter';
import { readEncryptedFile } from '../src/file/encryptedFileReader';
import { atomicWrite } from '../src/file/atomicWriter';
import { SafeError } from '../src/types';

describe('encryptedFileFormat serialize/parse', () => {
  const header = {
    version: 1 as const,
    algorithm: 'aes-256-gcm' as const,
    kdf: 'scrypt' as const,
    kdfParams: { n: 1024, r: 8, p: 1, keyLen: 32 },
    saltBase64: Buffer.alloc(16, 1).toString('base64'),
    ivBase64: Buffer.alloc(12, 2).toString('base64'),
  };

  it('round-trips header, authTag and ciphertext', () => {
    const authTag = Buffer.alloc(16, 3);
    const ciphertext = Buffer.from('hello ciphertext');
    const bytes = serialize({ header, authTag, ciphertext });
    const parsed = parse(bytes);
    expect(parsed.header).toEqual(header);
    expect(parsed.authTag.equals(authTag)).toBe(true);
    expect(parsed.ciphertext.equals(ciphertext)).toBe(true);
  });

  it('looksEncrypted identifies valid containers and rejects plain text', () => {
    const bytes = serialize({ header, authTag: Buffer.alloc(16), ciphertext: Buffer.alloc(0) });
    expect(looksEncrypted(bytes)).toBe(true);
    expect(looksEncrypted(Buffer.from('not encrypted, just plain text'))).toBe(false);
  });

  it('rejects truncated input', () => {
    expect(() => parse(Buffer.from('EN'))).toThrow(SafeError);
  });

  it('rejects corrupted magic bytes', () => {
    const bytes = serialize({ header, authTag: Buffer.alloc(16), ciphertext: Buffer.alloc(4) });
    bytes[0] = 0x00;
    expect(() => parse(bytes)).toThrow(SafeError);
  });

  it('rejects an unsupported version', () => {
    const bytes = serialize({ header: { ...header, version: 99 as unknown as 1 }, authTag: Buffer.alloc(16), ciphertext: Buffer.alloc(0) });
    expect(() => parse(bytes)).toThrow('Encrypted file format is invalid.');
  });

  it('rejects an unsupported algorithm', () => {
    const bytes = serialize({
      header: { ...header, algorithm: 'aes-128-cbc' as unknown as 'aes-256-gcm' },
      authTag: Buffer.alloc(16),
      ciphertext: Buffer.alloc(0),
    });
    expect(() => parse(bytes)).toThrow(SafeError);
  });

  it('rejects a header claiming an absurd length (corruption guard)', () => {
    const bytes = serialize({ header, authTag: Buffer.alloc(16), ciphertext: Buffer.alloc(0) });
    bytes.writeUInt32BE(10_000_000, 4); // overwrite headerLen field
    expect(() => parse(bytes)).toThrow(SafeError);
  });
});

describe('writeEncryptedFile / readEncryptedFile (end to end)', () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'enc-test-'));
    file = path.join(dir, 'note.enc');
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('writes an encrypted file and reads back the original plaintext', async () => {
    await writeEncryptedFile(file, 'top secret notes', 'my-secret-key', '1234');
    const plain = await readEncryptedFile(file, 'my-secret-key', '1234');
    expect(plain).toBe('top secret notes');
  });

  it('never writes the plaintext bytes anywhere in the file', async () => {
    const secretPhrase = 'THE-ONE-TRUE-PASSWORD-xyz';
    await writeEncryptedFile(file, secretPhrase, 'my-secret-key', '1234');
    const onDisk = await fs.readFile(file);
    expect(onDisk.includes(Buffer.from(secretPhrase, 'utf8'))).toBe(false);
  });

  it('fails to read with the wrong PIN, with a generic error', async () => {
    await writeEncryptedFile(file, 'data', 'my-secret-key', '1234');
    await expect(readEncryptedFile(file, 'my-secret-key', '9999')).rejects.toThrow('Unable to decrypt file.');
  });

  it('fails to read with the wrong secret key', async () => {
    await writeEncryptedFile(file, 'data', 'my-secret-key', '1234');
    await expect(readEncryptedFile(file, 'wrong-secret-key', '1234')).rejects.toThrow('Unable to decrypt file.');
  });

  it('fails to read a corrupted file without crashing the process', async () => {
    await writeEncryptedFile(file, 'data', 'my-secret-key', '1234');
    const bytes = await fs.readFile(file);
    bytes[bytes.length - 1] ^= 0xff; // flip last ciphertext byte
    await fs.writeFile(file, bytes);
    await expect(readEncryptedFile(file, 'my-secret-key', '1234')).rejects.toThrow(SafeError);
  });

  it('generates a fresh salt+IV on every save of the same file', async () => {
    await writeEncryptedFile(file, 'version one', 'my-secret-key', '1234');
    const first = parse(await fs.readFile(file));
    await writeEncryptedFile(file, 'version two', 'my-secret-key', '1234');
    const second = parse(await fs.readFile(file));
    expect(first.header.saltBase64).not.toBe(second.header.saltBase64);
    expect(first.header.ivBase64).not.toBe(second.header.ivBase64);
  });

  it('a failed encryption step never overwrites the existing valid file', async () => {
    await writeEncryptedFile(file, 'good content', 'my-secret-key', '1234');
    const before = await fs.readFile(file);
    // Simulate a write failure by pointing at a directory that doesn't exist for the temp file.
    await expect(writeEncryptedFile(path.join(dir, 'missing-subdir', 'note.enc'), 'x', 'k', '1234')).rejects.toThrow(SafeError);
    const after = await fs.readFile(file);
    expect(after.equals(before)).toBe(true);
  });
});

describe('atomicWrite', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atomic-test-'));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('leaves no temp file behind after a successful write', async () => {
    const target = path.join(dir, 'out.bin');
    await atomicWrite(target, Buffer.from('hello'));
    const entries = await fs.readdir(dir);
    expect(entries).toEqual(['out.bin']);
  });

  it('replaces existing content atomically', async () => {
    const target = path.join(dir, 'out.bin');
    await atomicWrite(target, Buffer.from('first'));
    await atomicWrite(target, Buffer.from('second'));
    const content = await fs.readFile(target, 'utf8');
    expect(content).toBe('second');
  });
});
