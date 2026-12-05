import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as os from 'os';
import { writeEncryptedFile } from '../src/file/encryptedFileWriter';
import { readEncryptedFile } from '../src/file/encryptedFileReader';
import { SafeError } from '../src/types';

describe('plaintext/secret/PIN never appear in artifacts available to attackers', () => {
  let dir: string;
  let file: string;
  const SECRET_KEY = 'super-secret-master-key';
  const PIN = '13579';
  const PLAINTEXT = 'confidential: launch codes are 00000';

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sec-test-'));
    file = path.join(dir, 'note.enc');
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('on-disk bytes contain neither the plaintext, the secret key, nor the PIN', async () => {
    await writeEncryptedFile(file, PLAINTEXT, SECRET_KEY, PIN);
    const onDisk = await fs.readFile(file);
    expect(onDisk.includes(Buffer.from(PLAINTEXT, 'utf8'))).toBe(false);
    expect(onDisk.includes(Buffer.from(SECRET_KEY, 'utf8'))).toBe(false);
    expect(onDisk.includes(Buffer.from(PIN, 'utf8'))).toBe(false);
  });

  it('a decrypt failure error message never includes the PIN, secret key, plaintext or ciphertext', async () => {
    await writeEncryptedFile(file, PLAINTEXT, SECRET_KEY, PIN);
    try {
      await readEncryptedFile(file, SECRET_KEY, 'wrong-pin-00000');
      throw new Error('expected readEncryptedFile to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(SafeError);
      const message = (err as Error).message;
      expect(message).not.toContain(PIN);
      expect(message).not.toContain('wrong-pin-00000');
      expect(message).not.toContain(SECRET_KEY);
      expect(message).not.toContain(PLAINTEXT);
      expect(message).toBe('Unable to decrypt file.');
    }
  });

  it('console.error/warn/log are never called with the plaintext, secret key, or PIN during a full write+read cycle', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await writeEncryptedFile(file, PLAINTEXT, SECRET_KEY, PIN);
    await readEncryptedFile(file, SECRET_KEY, PIN);

    const allCalls = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls]
      .flat()
      .map((arg) => String(arg));

    for (const call of allCalls) {
      expect(call).not.toContain(PLAINTEXT);
      expect(call).not.toContain(SECRET_KEY);
      expect(call).not.toContain(PIN);
    }

    logSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });
});
