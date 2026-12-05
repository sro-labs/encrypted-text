import * as vscode from 'vscode';
import { SecretManager } from '../security/secretManager';
import { promptForNewPin } from '../security/pinManager';
import { writeEncryptedFile } from '../file/encryptedFileWriter';
import { showSafeError } from '../ui/notifications';
import { SafeError } from '../types';

export function registerNewEncryptedFile(_context: vscode.ExtensionContext, secretManager: SecretManager): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.newEncryptedFile', async () => {
    try {
      await secretManager.get(); // throws SafeError if not configured yet

      const saveUri = await vscode.window.showSaveDialog({
        filters: { 'Encrypted Text': ['enc'] },
        saveLabel: 'Create Encrypted File',
      });
      if (!saveUri) {
        return;
      }
      if (!saveUri.fsPath.endsWith('.enc')) {
        throw new SafeError('Encrypted files must use the .enc extension.');
      }

      const pin = await promptForNewPin();
      if (!pin) {
        return;
      }
      const secretKey = await secretManager.get();

      // Create the file with empty content first, so it exists and is a
      // valid encrypted container before the user ever types anything —
      // nothing plaintext ever touches disk, including at creation time.
      await writeEncryptedFile(saveUri.fsPath, '', secretKey, pin);

      await vscode.commands.executeCommand('vscode.openWith', saveUri, 'encryptedText.editor');
    } catch (err) {
      await showSafeError(err);
    }
  });
}
