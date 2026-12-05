import * as vscode from 'vscode';
import { EncryptedEditorProvider } from '../editor/encryptedEditorProvider';
import { showSafeError } from '../ui/notifications';
import { SafeError } from '../types';

/**
 * Clears the in-memory plaintext and PIN for the active (or targeted)
 * encrypted document and re-renders the webview with content hidden.
 * KNOWN LIMITATION: VS Code does not provide an API to forcibly purge a
 * webview's already-rendered DOM/JS heap, so a locked document's prior
 * plaintext may linger briefly in the webview process's memory until that
 * process reclaims it. We mitigate by also clearing the HTML content.
 */
export function registerLockFile(_context: vscode.ExtensionContext, provider: EncryptedEditorProvider): vscode.Disposable {
  return vscode.commands.registerCommand('encryptedText.lockFile', async (resource?: vscode.Uri) => {
    try {
      const uri = resource ?? vscode.window.activeTextEditor?.document.uri;
      if (!uri) {
        throw new SafeError('No encrypted file is active.');
      }
      provider.lock(uri);
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
      void vscode.window.showInformationMessage('File locked. Reopen it to authenticate again.');
    } catch (err) {
      await showSafeError(err);
    }
  });
}
