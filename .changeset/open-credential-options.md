---
'type-git': minor
---

Credential configuration is supported in full, on `createGit` (every command, including `clone` and `lsRemote`) and on `open()` / `openRaw()` / `openBare()`, with the same `CredentialConfig` type. Every field used to be ignored except `helper` and `helperPath`.

- `provider`, `password` and `token` are answered by type-git itself: it passes Git a credential helper that runs the current runtime (Node.js, Bun or Deno) and forwards Git's request to the calling process over a private per-command socket (a Unix socket in a `0700` directory, or loopback TCP on Windows, with a random token). Secrets are not put on the command line or in audit events. Git LFS asks Git for credentials, so its transfers use them too. Electron main processes run the helper with `ELECTRON_RUN_AS_NODE=1`, and `bun build --compile` executables with `BUN_BE_BUN=1`; `SocketCredentialBridge` is exported from the runtime entries to run it with another program.
- `url` limits a configuration to the remotes that match it, as Git matches `credential.<url>.*` keys. Without it, `provider`, `password` and `token` answer every HTTP(S) host Git asks about, including hosts a repository names itself (a committed `.lfsconfig`, submodule URLs, redirects), so set it whenever a secret belongs to one server.
- A Node.js single executable application or a `deno compile` executable cannot run the helper; `provider`, `password` and `token` then throw `GitError` kind `CapabilityMissing` (pass a `SocketCredentialBridge` with a runtime executable instead). The Node.js helper runs with `NODE_OPTIONS` cleared. Under Deno, these fields need `--allow-net`.
- `provider` receives `{ protocol, host, path?, username?, wwwAuth? }` and an `AbortSignal` that aborts with the command. It may return `undefined` to let Git ask the next helper; a provider that throws is passed over the same way, and if the command then fails it rejects with that error (a later helper that answers makes it succeed). `CredentialRequest.protocol` is now the string Git sends (Git never asks credential helpers for SSH).
- Helpers are asked in the order `provider`, `password` / `token`, `helper`, then the same for `fallback`. `onAuthFailure` is called when Git rejects (`erase`s) a credential that type-git gave.
- When `provider`, `password` or `token` is set, the helpers from your Git configuration files are not asked (`-c credential.helper=` comes first), so a system helper such as Git Credential Manager cannot answer or prompt first. `configuredHelpers: 'keep'` asks them first again.
- `helper` and `helperPath` keep working as before for a helper you provide yourself; several `helperPath` directories (through `fallback`) are all put on `PATH`. An empty `helper` is now passed as `credential.helper=`, which clears the configured helpers; it used to be dropped.
- `username` is passed as `-c credential.username=<name>`, the default user name Git sends.
- `credentialHelper` on `open()` now sets the credential helper, the same as `credential.helper`; two different values throw `GitArgumentError`.
- `ignoreSystemConfig: true` now sets `GIT_CONFIG_NOSYSTEM=1` for the repository's commands. A value other than a boolean throws `GitArgumentError`.
- A `credential` (or `credentialHelper`) given to `open()` replaces the `createGit` configuration as a whole, so a secret meant for one remote is not sent to another repository's remotes. Without one, the repository keeps the `createGit` configuration.
- Values that are not strings, hold NUL (or, for user names, secrets and `url`, line breaks), an empty `password` or `token`, a `url` with `=`, or a provider without a runtime that supports it are refused before any process starts (`GitArgumentError`, or `GitError` kind `CapabilityMissing` for an adapter without `credential`).
- `fatal: could not read Password for '…': terminal prompts disabled` is now categorized as an authentication error, like the user name variant.
- If removing a command's credential endpoint fails, the command's result or error stands and the audit `end` event carries the failure as `cleanupError`.

`CredentialHelperConfig` (the runner's type) is now an alias of `CredentialConfig`.
