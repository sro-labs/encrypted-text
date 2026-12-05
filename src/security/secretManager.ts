import * as vscode from 'vscode';
import { SafeError } from '../types';

const SECRET_STORAGE_KEY = 'encryptedText.masterSecretKey';

/**
 * Wraps vscode.SecretStorage for the user's master secret key.
 * The secret is OS-keychain-backed (Keychain/Credential Manager/libsecret)
 * via VS Code — it is never written to settings.json, workspace state,
 * source control, or logs.
 */
export class SecretManager {
  constructor(private readonly secrets: vscode.SecretStorage) {}

  async isConfigured(): Promise<boolean> {
    const value = await this.secrets.get(SECRET_STORAGE_KEY);
    return typeof value === 'string' && value.length > 0;
  }

  async store(secretKey: string): Promise<void> {
    if (!secretKey || secretKey.length < 8) {
      throw new SafeError('Secret key must be at least 8 characters.');
    }
    await this.secrets.store(SECRET_STORAGE_KEY, secretKey);
  }

  async get(): Promise<string> {
    const value = await this.secrets.get(SECRET_STORAGE_KEY);
    if (!value) {
      throw new SafeError('Secret key is not configured.');
    }
    return value;
  }

  async delete(): Promise<void> {
    await this.secrets.delete(SECRET_STORAGE_KEY);
  }
}
