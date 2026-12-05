import * as vscode from 'vscode';
import { SecretManager } from './security/secretManager';
import { EncryptedEditorProvider } from './editor/encryptedEditorProvider';
import { registerConfigureSecretKey } from './commands/configureSecretKey';
import { registerChangeSecretKey } from './commands/changeSecretKey';
import { registerNewEncryptedFile } from './commands/newEncryptedFile';
import { registerOpenEncryptedFile } from './commands/openEncryptedFile';
import { registerLockFile } from './commands/lockFile';
import { registerEncryptExistingFile } from './commands/encryptExistingFile';
import { registerDecryptExportFile } from './commands/decryptExportFile';

export function activate(context: vscode.ExtensionContext): void {
  const secretManager = new SecretManager(context.secrets);
  const editorProvider = new EncryptedEditorProvider(secretManager);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(EncryptedEditorProvider.viewType, editorProvider, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    }),
    registerConfigureSecretKey(context, secretManager),
    registerChangeSecretKey(context, secretManager),
    registerNewEncryptedFile(context, secretManager),
    registerOpenEncryptedFile(context),
    registerLockFile(context, editorProvider),
    registerEncryptExistingFile(context, secretManager),
    registerDecryptExportFile(context, secretManager)
  );
}

export function deactivate(): void {
  // No persistent resources to tear down; EncryptedDocument.dispose()
  // already clears in-memory plaintext/PIN per-document on editor close.
}
