import * as vscode from 'vscode';
import { readEncryptedFile } from '../file/encryptedFileReader';
import { writeEncryptedFile } from '../file/encryptedFileWriter';
import { SecretManager } from '../security/secretManager';
import { promptForPin } from '../security/pinManager';
import { SafeError } from '../types';

/**
 * In-memory representation of an open encrypted file.
 *
 * Deliberately NOT a vscode.TextDocument: TextDocuments are what VS Code's
 * autosave, hot-exit, backup and undo/redo stack are built around, and all
 * of those mechanisms would otherwise persist plaintext to disk outside
 * our control. By keeping plaintext only in this plain object + the
 * webview's DOM, none of those VS Code subsystems ever see it.
 */
export class EncryptedDocument implements vscode.CustomDocument {
  plaintext: string;
  pin: string | undefined; // retained only while the document stays open & unlocked, for re-save
  locked = false;

  constructor(
    public readonly uri: vscode.Uri,
    plaintext: string,
    pin: string
  ) {
    this.plaintext = plaintext;
    this.pin = pin;
  }

  dispose(): void {
    // Best-effort clear; JS strings are immutable so this cannot guarantee
    // wiping underlying memory — documented limitation (see README).
    this.plaintext = '';
    this.pin = undefined;
  }
}

export class EncryptedEditorProvider implements vscode.CustomEditorProvider<EncryptedDocument> {
  public static readonly viewType = 'encryptedText.editor';

  private readonly onDidChangeCustomDocumentEmitter = new vscode.EventEmitter<
    vscode.CustomDocumentEditEvent<EncryptedDocument>
  >();
  readonly onDidChangeCustomDocument = this.onDidChangeCustomDocumentEmitter.event;

  /** Registry so the Lock command can reach the open document for the active editor. */
  public readonly openDocuments = new Map<string, EncryptedDocument>();

  constructor(private readonly secretManager: SecretManager) {}

  async openCustomDocument(uri: vscode.Uri): Promise<EncryptedDocument> {
    const secretKey = await this.secretManager.get(); // throws SafeError if not configured
    const pin = await promptForPin('Enter PIN to open this file');
    if (pin === undefined) {
      throw new SafeError('Open cancelled.');
    }
    const plaintext = await readEncryptedFile(uri.fsPath, secretKey, pin);
    const doc = new EncryptedDocument(uri, plaintext, pin);
    this.openDocuments.set(uri.toString(), doc);
    return doc;
  }

  async resolveCustomEditor(document: EncryptedDocument, webviewPanel: vscode.WebviewPanel): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    webviewPanel.webview.html = this.renderHtml(document.locked ? '' : document.plaintext, document.locked);

    webviewPanel.webview.onDidReceiveMessage((message: { type: string; text?: string }) => {
      if (message.type === 'edit' && !document.locked && typeof message.text === 'string') {
        document.plaintext = message.text;
        this.onDidChangeCustomDocumentEmitter.fire({
          document,
          undo: () => undefined,
          redo: () => undefined,
        });
      }
    });

    webviewPanel.onDidDispose(() => {
      this.openDocuments.delete(document.uri.toString());
      document.dispose();
    });
  }

  async saveCustomDocument(document: EncryptedDocument): Promise<void> {
    if (document.locked) {
      throw new SafeError('File is locked. Reopen and authenticate to save changes.');
    }
    let pin = document.pin;
    if (!pin) {
      pin = await promptForPin('Enter PIN to save this file');
      if (pin === undefined) {
        throw new SafeError('Save cancelled.');
      }
    }
    const secretKey = await this.secretManager.get();
    await writeEncryptedFile(document.uri.fsPath, document.plaintext, secretKey, pin);
  }

  async saveCustomDocumentAs(document: EncryptedDocument, destination: vscode.Uri): Promise<void> {
    const pin = document.pin ?? (await promptForPin('Enter PIN to save a copy of this file'));
    if (pin === undefined) {
      throw new SafeError('Save cancelled.');
    }
    const secretKey = await this.secretManager.get();
    await writeEncryptedFile(destination.fsPath, document.plaintext, secretKey, pin);
  }

  async revertCustomDocument(document: EncryptedDocument): Promise<void> {
    const secretKey = await this.secretManager.get();
    const pin = document.pin ?? (await promptForPin('Enter PIN to reload this file'));
    if (pin === undefined) {
      throw new SafeError('Revert cancelled.');
    }
    document.plaintext = await readEncryptedFile(document.uri.fsPath, secretKey, pin);
  }

  async backupCustomDocument(
    document: EncryptedDocument,
    _context: vscode.CustomDocumentBackupContext
  ): Promise<vscode.CustomDocumentBackup> {
    // KNOWN LIMITATION: VS Code's hot-exit/backup subsystem expects a backup
    // artifact it can restore from. We deliberately do NOT write plaintext
    // to the backup location. Instead we encrypt it with the same
    // credentials and point VS Code at that encrypted backup. If the user
    // never re-enters their PIN before the window closes, the backup is
    // effectively lost (favoring "never persist plaintext" over hot-exit
    // convenience). This is documented in the README.
    const secretKey = await this.secretManager.get().catch(() => undefined);
    const pin = document.pin;
    const backupUri = vscode.Uri.file(`${document.uri.fsPath}.backup-${Date.now()}.enc`);
    if (secretKey && pin) {
      await writeEncryptedFile(backupUri.fsPath, document.plaintext, secretKey, pin);
    }
    return {
      id: backupUri.toString(),
      delete: async () => {
        try {
          await vscode.workspace.fs.delete(backupUri);
        } catch {
          /* best-effort cleanup */
        }
      },
    };
  }

  /** Called by the "Lock File" command. */
  lock(uri: vscode.Uri): void {
    const doc = this.openDocuments.get(uri.toString());
    if (doc) {
      doc.locked = true;
      doc.plaintext = '';
      doc.pin = undefined;
    }
  }

  async unlock(uri: vscode.Uri): Promise<void> {
    const doc = this.openDocuments.get(uri.toString());
    if (!doc) {
      return;
    }
    const secretKey = await this.secretManager.get();
    const pin = await promptForPin('Enter PIN to unlock this file');
    if (pin === undefined) {
      throw new SafeError('Unlock cancelled.');
    }
    doc.plaintext = await readEncryptedFile(doc.uri.fsPath, secretKey, pin);
    doc.pin = pin;
    doc.locked = false;
  }

  private renderHtml(plaintext: string, locked: boolean): string {
    const escaped = plaintext
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const lockedBanner = locked
      ? '<div class="banner">🔒 This file is locked. Run "Encrypted Text: Open Encrypted File" / reopen the editor to unlock.</div>'
      : '';
    return /* html */ `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  body { margin: 0; padding: 0; height: 100vh; display: flex; flex-direction: column; font-family: var(--vscode-editor-font-family); }
  .banner { padding: 8px 12px; background: var(--vscode-inputValidation-warningBackground); color: var(--vscode-inputValidation-warningForeground); }
  textarea {
    flex: 1; border: none; outline: none; resize: none; padding: 12px;
    background: var(--vscode-editor-background); color: var(--vscode-editor-foreground);
    font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size);
  }
  textarea[disabled] { opacity: 0.6; }
</style>
</head>
<body>
${lockedBanner}
<textarea id="editor" ${locked ? 'disabled' : ''} spellcheck="false">${escaped}</textarea>
<script>
  const vscode = acquireVsCodeApi();
  const editor = document.getElementById('editor');
  editor.addEventListener('input', () => {
    vscode.postMessage({ type: 'edit', text: editor.value });
  });
</script>
</body>
</html>`;
  }
}
