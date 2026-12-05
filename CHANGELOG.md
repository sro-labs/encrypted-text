# Changelog

## 0.1.0

Initial release.

- AES-256-GCM encryption with scrypt-derived keys (secret key + PIN)
- Custom editor provider keeping plaintext out of VS Code's TextDocument lifecycle
- Commands: Configure/Change Secret Key, New/Open Encrypted File, Lock File,
  Encrypt Existing File, Decrypt/Export File
- Versioned binary file format (`.enc`)
- Atomic file writes
- Unit tests for crypto, file format, and security properties
