import * as vscode from 'vscode';
import { SafeError } from '../types';

/**
 * Shows an error to the user. If `err` is a SafeError its message is
 * already vetted (no PIN/secret/plaintext/ciphertext/derived-key content);
 * anything else is collapsed to a generic message so unexpected internal
 * errors can never leak sensitive detail through the UI.
 */
export async function showSafeError(err: unknown, fallback = 'An unexpected error occurred.'): Promise<void> {
  const message = err instanceof SafeError ? err.message : fallback;
  await vscode.window.showErrorMessage(message);
}
