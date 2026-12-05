# Encrypted Text

A VS Code extension for writing, saving and reopening encrypted text files
(`.enc`) without plaintext ever touching disk unencrypted.

> ⚠️ **This extension protects encrypted files at rest.** It does not
> protect plaintext while it is displayed on screen, or while the
> operating system / VS Code session itself is compromised. See
> [Threat Model](#threat-model).

## Features

- AES-256-GCM authenticated encryption (confidentiality + integrity + authentication)
- Two independent secrets required to decrypt: a persisted **secret key**
  (OS-keychain-backed via `vscode.SecretStorage`) and a per-operation **PIN**
- Plaintext lives only in extension-host memory and the editor's webview —
  never in a `vscode.TextDocument`, so VS Code's autosave/hot-exit/backup
  machinery can't silently write it to disk
- Versioned, extensible binary file format
- Atomic writes: a failed save never corrupts the existing encrypted file
- Fresh salt + IV generated on every save (no nonce reuse, ever)
- Generic error messages: you cannot tell from the UI whether the PIN,
  the secret key, or the ciphertext itself was wrong

## Installation

```bash
npm install
npm run compile
npm run package   # produces encrypted-text-<version>.vsix
```

Install the generated `.vsix` via **Extensions → ⋯ → Install from VSIX…**.

## Quick Start

1. `Encrypted Text: Configure Secret Key` — set your master secret key once.
2. `Encrypted Text: New Encrypted File` — choose a `.enc` path, set a PIN
   for this file, and start typing.
3. Save as normal (`Ctrl+S` / `Cmd+S`). The extension encrypts before
   writing anything to disk.
4. Reopen the file (double-click, or `Encrypted Text: Open Encrypted File`)
   and enter the PIN to decrypt it back into the editor.

## How Encryption Works

```mermaid
flowchart LR
    A[Plaintext in webview] --> B[AES-256-GCM encrypt]
    B --> C[Binary .enc container]
    C -->|save| D[Atomic write to disk]
    D -->|open + PIN| E[AES-256-GCM decrypt + verify tag]
    E --> A
```

- **Algorithm:** AES-256-GCM (`crypto.createCipheriv` / `createDecipheriv`
  from Node's built-in `crypto` module — no hand-rolled cryptography).
- **Key derivation:** `scrypt` over `secretKey + "\0" + pin`, with a
  16-byte random salt per file-write and parameters `N=32768, r=8, p=1`
  (≈25–60 ms, ~32 MB memory — an interactive-use floor per OWASP
  guidance). Combining the secret key and PIN means either one alone is
  insufficient to decrypt.
- **Nonce:** a fresh, cryptographically random 12-byte IV is generated on
  **every** encryption, including re-saves of the same file.

## Secret Key Management

```mermaid
sequenceDiagram
    participant U as User
    participant C as Command: Configure Secret Key
    participant S as vscode.SecretStorage (OS keychain)
    U->>C: Run command
    C->>U: Enter secret key / Confirm secret key
    C->>C: Validate match & length
    C->>S: secrets.store(key)
    Note over S: Never written to settings.json,<br/>workspace state, git, or logs
```

Use `Encrypted Text: Change Secret Key` to replace it. **Changing the key
does not re-encrypt existing files** — files stay readable only with the
secret key (+ PIN) they were originally encrypted under. Full key rotation
across existing files is a known limitation (see below).

## PIN Usage

The PIN is requested via a masked input box for every protected operation
(save, open, lock/unlock, decrypt-export). It is held in memory only for
the lifetime of the operation that needs it (and, while a document stays
open and unlocked, so repeated saves don't re-prompt) and is never written
to settings, `SecretStorage`, logs, or telemetry. JS strings are immutable,
so this is "never intentionally persisted," not "guaranteed wiped from
process memory" — see Limitations.

## File Format

Binary, versioned, little surface for parser bugs:

```
[4 bytes]  magic "ENX1"
[4 bytes]  header length (big-endian uint32)
[N bytes]  header JSON: { version, algorithm, kdf, kdfParams, saltBase64, ivBase64 }
[16 bytes] AES-GCM authentication tag
[rest]     ciphertext
```

Metadata is JSON rather than fixed binary offsets so future versions can
add algorithms, KDF parameters, key-rotation markers, or other metadata
without breaking readers of older files — `version` is validated and an
unrecognized version/algorithm/KDF is rejected rather than guessed at.

## Security Model

| Property | How it's provided |
|---|---|
| Confidentiality | AES-256-GCM |
| Integrity | GCM authentication tag, verified before any plaintext is returned |
| Authentication | Two-factor key derivation (secret key + PIN) via scrypt |
| No nonce reuse | Fresh random IV generated per encryption call |
| No plaintext at rest | Plaintext held only in extension-host memory / webview DOM |
| Fail-safe writes | Atomic temp-file + rename; failed encryption never touches the existing file |
| No oracle | All decrypt failures surface as the single message "Unable to decrypt file." |

**Never used:** hand-rolled crypto, XOR, Base64-as-encryption, MD5, SHA-1,
hardcoded keys, deterministic IVs, PINs in settings.

## Threat Model

**Protects against:**
- Accidental plaintext leakage to disk during normal editing/saving
- Unauthorized reading of an `.enc` file by someone without the secret key + PIN
- A stolen/copied `.enc` file (useless without both secrets)
- Undetected tampering or corruption of an `.enc` file (GCM tag catches this)
- Weak-PIN brute force being slowed by scrypt's cost parameters
- Accidental secret/PIN leakage through this extension's own logs or errors

**Does NOT protect against** (explicitly out of scope):
- Malware or any process running with the user's OS privileges
- Keyloggers
- A compromised operating system or VS Code installation
- Other, malicious VS Code extensions running in the same host
- Plaintext visible on screen / screenshots / screen recording
- Memory inspection by a privileged local attacker
- Weak secret keys or PINs chosen by the user

This extension is **not** a claim of "100% secure" storage — it raises the
bar for at-rest confidentiality and integrity within VS Code's extension
model, nothing more.

## Limitations

- **Hot-exit / backup:** VS Code's backup subsystem expects a restorable
  artifact. We write an *encrypted* backup (reusing the same secret +
  PIN) rather than a plaintext one. If the PIN isn't available in memory
  when VS Code requests a backup, no backup is written for that save —
  favoring "never persist plaintext" over hot-exit convenience.
- **Undo/redo and autosave** are intentionally not wired to a
  `vscode.TextDocument`, so VS Code's own undo stack and autosave timer do
  not apply to encrypted files; editing history lives only in the webview
  for the current session.
- **Lock command:** clears our own references to plaintext/PIN and closes
  the editor, but VS Code provides no API to force-purge a webview
  process's already-rendered memory — residual data may linger briefly
  until that webview process is reclaimed.
- **In-memory secrets:** JavaScript strings are immutable; neither the PIN
  nor derived keys can be forcibly zeroed from the V8 heap. "Not
  persisted" is a stronger guarantee than "wiped from RAM."
- **Key rotation:** `Change Secret Key` updates what new files use; it does
  not re-encrypt existing `.enc` files under the new key.
- **Large files:** the current implementation loads full file content into
  memory for encryption/decryption. Recommended ceiling: a few tens of MB
  per file. True streaming encryption for very large files is not yet
  implemented.

## Development

```bash
npm install
npm run watch     # esbuild in watch mode
npm run lint
npm test          # vitest — crypto, file-format, and security tests
```

### Architecture

```
src/
├── extension.ts            # activation: wires providers + commands
├── commands/                # one command per user-facing action
├── crypto/                  # encryption.ts, keyDerivation.ts, secureRandom.ts — pure, no vscode import
├── file/                     # binary format, atomic writer, high-level read/write
├── editor/                   # CustomEditorProvider — the plaintext/disk boundary
├── security/                 # SecretStorage wrapper, PIN prompting
└── ui/                       # input boxes, error presentation
```

`src/crypto` and `src/file` have no dependency on the `vscode` module, so
they're unit-testable in plain Node (see `test/`).

### Why `CustomEditorProvider`, not a `TextDocument`

A `vscode.TextDocument` is the backing store for VS Code's autosave,
hot-exit, backup and undo/redo. Opening an `.enc` file as a normal text
document and swapping its content would mean all of those subsystems
operate on plaintext behind our backs. `CustomEditorProvider` instead
gives us full control: we own `openCustomDocument` (decrypt into our own
in-memory object), `resolveCustomEditor` (render plaintext only inside a
webview), and `saveCustomDocument` (encrypt before any disk write) — so no
VS Code subsystem we don't control ever sees plaintext.

## Testing

```bash
npm test
```

Covers: encrypt/decrypt round trips (ASCII, Unicode, empty, 2 MB), wrong
PIN, wrong secret key, tampered ciphertext/tag/IV, malformed/corrupted
file headers, unsupported version/algorithm, atomic-write failure
preserving the existing file, fresh salt/IV per save, and that plaintext/
secret/PIN never appear on disk, in error messages, or in console output.

## Packaging

```bash
npm run package
```

Produces `encrypted-text-<version>.vsix` via `@vscode/vsce`.

## FAQ

**What happens if I forget my PIN or secret key?**
The file cannot be decrypted. There is no recovery mechanism — that's the
point of authenticated encryption.

**Can I change the file extension?**
The custom editor is registered for `*.enc`. Renaming the association
requires editing `package.json`'s `customEditors` contribution.

**Is this a replacement for full-disk encryption?**
No — see [Threat Model](#threat-model).
