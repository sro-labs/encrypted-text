import * as vscode from 'vscode';
import { SecretManager } from '../security/secretManager';
import { promptForNewSecretKey } from '../ui/input';
import { showSafeError } from '../ui/notifications';

/**
 * Replaces the stored secret key. NOTE: this does not re-encrypt existing
 * .enc files — they were encrypted under the old secret key + their PIN
 * and remain openable only with that old key. A full key-rotation workflow
 * (re-encrypt all files under the new key) is out of scope for v1 and is
 * listed as a known limitation in the README.
 */
export function registerChangeSecretKey(_context: vscode.ExtensionContext, secretManager: SecretManager): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.changeSecretKey', async () => {
    try {
      const isConfigured = await secretManager.isConfigured();
      if (isConfigured) {
        const confirm = await vscode.window.showWarningMessage(
          'Changing the secret key will make files encrypted under the old key unreadable unless you remember it. Continue?',
          { modal: true },
          'Continue'
        );
        if (confirm !== 'Continue') {
          return;
        }
      }
      const key = await promptForNewSecretKey();
      if (!key) {
        return;
      }
      await secretManager.store(key);
      void vscode.window.showInformationMessage('Secret key updated.');
    } catch (err) {
      await showSafeError(err);
    }
  });
}
