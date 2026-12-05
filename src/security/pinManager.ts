import * as vscode from 'vscode';

/**
 * Prompts for a PIN via a masked input box. The PIN is never written to
 * disk, SecretStorage, workspace state, or logs — it exists only as a
 * local variable for the duration of the encrypt/decrypt call that needs
 * it, and is discarded (left for GC) immediately after key derivation.
 * JS strings are immutable, so true in-memory wiping is not guaranteed —
 * this is a documented limitation, not a claim of perfect erasure.
 *
 * Returns undefined if the user cancels; callers must treat that as a
 * clean cancellation, not an error.
 */
export async function promptForPin(prompt: string): Promise<string | undefined> {
  return vscode.window.showInputBox({
    title: prompt,
    password: true,
    ignoreFocusOut: true,
    placeHolder: 'Enter PIN',
    validateInput: (value) => (value.length === 0 ? 'PIN is required.' : undefined),
  });
}

/** Prompts for a new PIN twice and confirms they match, without echoing either. */
export async function promptForNewPin(): Promise<string | undefined> {
  const pin = await vscode.window.showInputBox({
    title: 'Create a PIN for this file',
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => (value.length < 4 ? 'PIN must be at least 4 characters.' : undefined),
  });
  if (!pin) {
    return undefined;
  }
  const confirm = await vscode.window.showInputBox({
    title: 'Confirm PIN',
    password: true,
    ignoreFocusOut: true,
  });
  if (confirm === undefined) {
    return undefined;
  }
  if (pin !== confirm) {
    void vscode.window.showErrorMessage('PINs do not match.');
    return undefined;
  }
  return pin;
}
