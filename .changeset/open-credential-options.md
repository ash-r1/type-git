---
'type-git': minor
---

`git.open()`, `openRaw()` and `openBare()` no longer ignore options they declared:

- `credentialHelper` now sets the credential helper (`-c credential.helper=<helper>`), the same as `credential.helper`. Naming two different helpers through both throws `GitArgumentError`. An empty helper is now passed as `credential.helper=`, which clears the helpers from your configuration; it used to be dropped.
- `credential.username` is now passed as `-c credential.username=<name>`, the default user name Git sends.
- `ignoreSystemConfig: true` now sets `GIT_CONFIG_NOSYSTEM=1` for the repository's commands, so Git skips the system configuration file. A value other than a boolean throws `GitArgumentError`.
- **Breaking:** `credential.provider`, `password`, `token`, `fallback` and `onAuthFailure` were never implemented: Git never received them, so a fetch or push that needed them failed with an authentication error. Setting any of them now throws `GitArgumentError` when the repository is opened, and the fields are marked `@deprecated`. Use `credential.helper` (for example a `!<shell command>` helper or a helper binary with `helperPath`) or `GIT_ASKPASS` in `env`.
- A helper, helper path or user name that is not a string or holds NUL or a newline throws `GitArgumentError`. All of these checks run before any process starts.
- An `open()` call whose `credential` names neither `helper` nor `helperPath` keeps the credential helper configured on `createGit`; it used to drop it.

The helpers, `credential.username`, `GIT_ASKPASS` and the authentication error category are now checked against real Git and a local HTTP server that requires Basic authentication.
