import * as vscode from 'vscode';
import { showSafeError } from '../ui/notifications';

/**
 * File-picker entry point. Actual decryption/PIN-prompt flow happens in
 * EncryptedEditorProvider.openCustomDocument once VS Code opens the URI
 * with our custom editor (also triggered automatically by the file
 * association when a user double-clicks a .enc file).
 */
export function registerOpenEncryptedFile(_context: vscode.ExtensionContext): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.openEncryptedFile', async () => {
    try {
      const uris = await vscode.window.showOpenDialog({
        filters: { 'Encrypted Text': ['enc'] },
        canSelectMany: false,
        openLabel: 'Open Encrypted File',
      });
      if (!uris || uris.length === 0) {
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', uris[0], 'encryptedText.editor');
    } catch (err) {
      await showSafeError(err);
    }
  });
}
