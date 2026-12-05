import * as vscode from 'vscode';
import { SecretManager } from '../security/secretManager';
import { promptForNewSecretKey } from '../ui/input';
import { showSafeError } from '../ui/notifications';

export function registerConfigureSecretKey(_context: vscode.ExtensionContext, secretManager: SecretManager): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.configureSecretKey', async () => {
    try {
      if (await secretManager.isConfigured()) {
        const choice = await vscode.window.showWarningMessage(
          'A secret key is already configured. Use "Change Secret Key" to replace it.',
          'Open Change Secret Key'
        );
        if (choice) {
          await vscode.commands.executeCommand('encryptedText.changeSecretKey');
        }
        return;
      }
      const key = await promptForNewSecretKey();
      if (!key) {
        return;
      }
      await secretManager.store(key);
      void vscode.window.showInformationMessage('Secret key configured and stored securely.');
    } catch (err) {
      await showSafeError(err);
    }
  });
}
