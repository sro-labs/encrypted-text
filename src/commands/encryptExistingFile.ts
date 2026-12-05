import * as vscode from 'vscode';
import * as fs from 'fs/promises';
import { SecretManager } from '../security/secretManager';
import { promptForNewPin } from '../security/pinManager';
import { writeEncryptedFile } from '../file/encryptedFileWriter';
import { showSafeError } from '../ui/notifications';
import { SafeError } from '../types';

export function registerEncryptExistingFile(_context: vscode.ExtensionContext, secretManager: SecretManager): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.encryptExistingFile', async (resource?: vscode.Uri) => {
    try {
      const uri = resource ?? (await pickFile());
      if (!uri) {
        return;
      }
      const secretKey = await secretManager.get();

      const plaintext = await fs.readFile(uri.fsPath, 'utf8').catch(() => {
        throw new SafeError('Unable to read the selected file.');
      });

      const pin = await promptForNewPin();
      if (!pin) {
        return;
      }

      const targetPath = `${uri.fsPath}.enc`;
      await writeEncryptedFile(targetPath, plaintext, secretKey, pin);

      const deleteOriginal = await vscode.window.showWarningMessage(
        `Encrypted file created at ${targetPath}. Delete the original plaintext file?`,
        { modal: true },
        'Delete Original'
      );
      if (deleteOriginal === 'Delete Original') {
        await fs.unlink(uri.fsPath);
      }
      void vscode.window.showInformationMessage('File encrypted successfully.');
    } catch (err) {
      await showSafeError(err);
    }
  });
}

async function pickFile(): Promise<vscode.Uri | undefined> {
  const uris = await vscode.window.showOpenDialog({ canSelectMany: false, openLabel: 'Select File to Encrypt' });
  return uris?.[0];
}
