import * as vscode from 'vscode';

/** Prompts for a new secret key twice; never echoes it back after entry. */
export async function promptForNewSecretKey(): Promise<string | undefined> {
  const key = await vscode.window.showInputBox({
    title: 'Enter Secret Key',
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => (value.length < 8 ? 'Secret key must be at least 8 characters.' : undefined),
  });
  if (!key) {
    return undefined;
  }
  const confirm = await vscode.window.showInputBox({
    title: 'Confirm Secret Key',
    password: true,
    ignoreFocusOut: true,
  });
  if (confirm === undefined) {
    return undefined;
  }
  if (key !== confirm) {
    void vscode.window.showErrorMessage('Secret keys do not match.');
    return undefined;
  }
  return key;
}
