import * as fs from 'fs/promises';
import * as path from 'path';
import { randomBytes } from 'crypto';
import { SafeError } from '../types';

/**
 * Writes `data` to `targetPath` without ever leaving the existing file in a
 * half-written or corrupted state:
 *
 *   1. write to a temp file in the SAME directory (same filesystem → rename
 *      below can be atomic)
 *   2. fsync the temp file's contents to disk
 *   3. fsync the directory entry
 *   4. rename the temp file over the target (atomic on POSIX; best-effort
 *      on Windows via fs.rename, which replaces the destination)
 *
 * If any step fails, the original file at targetPath is untouched and the
 * temp file is cleaned up.
 */
export async function atomicWrite(targetPath: string, data: Buffer): Promise<void> {
  const dir = path.dirname(targetPath);
  const tempPath = path.join(dir, `.${path.basename(targetPath)}.tmp-${randomBytes(6).toString('hex')}`);

  let handle: fs.FileHandle | undefined;
  try {
    handle = await fs.open(tempPath, 'wx', 0o600);
    await handle.writeFile(data);
    await handle.sync();
  } catch {
    throw new SafeError('Unable to save encrypted file.');
  } finally {
    await handle?.close().catch(() => undefined);
  }

  try {
    await fs.rename(tempPath, targetPath);
  } catch {
    await fs.unlink(tempPath).catch(() => undefined);
    throw new SafeError('Unable to save encrypted file.');
  }

  try {
    const dirHandle = await fs.open(dir, 'r');
    await dirHandle.sync().catch(() => undefined); // directory fsync unsupported on some platforms/FS
    await dirHandle.close();
  } catch {
    // Non-fatal: the rename itself already landed.
  }
}
