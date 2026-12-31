---
'type-git': patch
---

`openRepo()`, `openBareRepo()` and `openAnyRepo()` run one Git process each (behavior change). What
ran more moved to functions of its own:

- `{ untrusted: true }` is replaced by `openUntrustedRepo()`, `openUntrustedBareRepo()` and
  `openUntrustedAnyRepo()`, which make the same checks and give the handle the same `-c`
  overrides. The `untrusted` option is refused, never ignored: its type names the new functions,
  and any value throws `GitArgumentError` before Git runs. Migrate with
  `openRepo(ctx, path, { untrusted: true })` → `openUntrustedRepo(ctx, path)` (and the same for
  the bare and any variants).
- `probeBare` is removed; any value throws `GitArgumentError`. `openBareRepo()` runs
  `git -c safe.bareRepository=all -C <path> rev-parse --is-bare-repository`, which opens a bare
  repository under `safe.bareRepository=explicit` in one process and keeps Git's other checks,
  such as the owner's. `openAnyRepo()` no longer asks again when Git refuses a bare repository
  under that setting; `openAnyRepoEx()` keeps that retry. `openRepo()` reports such a repository
  as `NotWorktreeRepo` without asking again.
- A rooted path that is a file fails with the same `Not a git repository: <path> (cannot change to
  '<path>': Not a directory)` message, found with the file system adapter instead of a second
  Git process; the error no longer carries that process's `exitCode` and `stderr`. The adapter
  needs `readDirectory` and `readFile` for this message; without them the spawn failure is
  reported unchanged.
