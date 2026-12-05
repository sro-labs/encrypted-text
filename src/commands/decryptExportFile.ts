import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import { SecretManager } from '../security/secretManager';
import { promptForPin } from '../security/pinManager';
import { readEncryptedFile } from '../file/encryptedFileReader';
import { showSafeError } from '../ui/notifications';
import { SafeError } from '../types';

/**
 * Explicit, user-initiated export of plaintext to a chosen location.
 * This is the one deliberate exception to "never write plaintext to
 * disk" — the user is knowingly asking for it, and is warned before it
 * happens.
 */
export function registerDecryptExportFile(_context: vscode.ExtensionContext, secretManager: SecretManager): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.decryptExportFile', async (resource?: vscode.Uri) => {
    try {
      const uri = resource ?? (await pickEncFile());
      if (!uri) {
        return;
      }
      const confirm = await vscode.window.showWarningMessage(
        'This will write decrypted plaintext to a new file on disk. Continue?',
        { modal: true },
        'Continue'
      );
      if (confirm !== 'Continue') {
        return;
      }

      const secretKey = await secretManager.get();
      const pin = await promptForPin('Enter PIN to decrypt this file');
      if (pin === undefined) {
        throw new SafeError('Export cancelled.');
      }
      const plaintext = await readEncryptedFile(uri.fsPath, secretKey, pin);

      const defaultTarget = uri.fsPath.endsWith('.enc') ? uri.fsPath.slice(0, -4) : `${uri.fsPath}.txt`;
      const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(defaultTarget) });
      if (!target) {
        return;
      }
      await fs.writeFile(target.fsPath, plaintext, 'utf8');
      void vscode.window.showInformationMessage('Decrypted copy saved. Remember this file is now unencrypted.');
    } catch (err) {
      await showSafeError(err);
    }
  });
}

async function pickEncFile(): Promise<vscode.Uri | undefined> {
  const uris = await vscode.window.showOpenDialog({
    filters: { 'Encrypted Text': ['enc'] },
    canSelectMany: false,
  });
  return uris?.[0];
}
