---
'type-git': patch
---

`openRepo()`, `openBareRepo()` and `openAnyRepo()` run one Git process each (behavior change). What
ran more moved to functions of its own:

- `{ untrusted: true }` is replaced by `openUntrustedRepo()`, `openUntrustedBareRepo()` and
  `openUntrustedAnyRepo()`, which make the same checks and give the handle the same `-c`
  overrides. The `untrusted` option is refused, never ignored: its type names the new functions,
  and any value but `undefined` throws `GitArgumentError` before Git runs. Migrate with
  `openRepo(ctx, path, { untrusted: true })` → `openUntrustedRepo(ctx, path)` (and the same for
  the bare and any variants).
- `probeBare` is removed; any value but `undefined` throws `GitArgumentError`. `openBareRepo()` runs
  `git -c safe.bareRepository=all -C <path> rev-parse --is-bare-repository --is-inside-git-dir
  --show-cdup --is-bare-repository --git-dir`, which opens a bare repository under
  `safe.bareRepository=explicit` in one process and keeps Git's other checks, such as the owner's.
  `openAnyRepo()` no longer asks again when Git refuses a bare repository under that setting;
  `openAnyRepoEx()` keeps that retry.
  `openRepo()` does not ask again either: it throws `NonZeroExit` with Git's `cannot use bare
  repository` line (before, a bare repository gave `NotWorktreeRepo`). `probeBare` defaulted to
  `true`, so a call that did not pass it also retried: an `openAnyRepo()` of a bare repository under
  `safe.bareRepository=explicit` now fails without a type error. The message of that refusal names
  `openBareRepo()` and `openAnyRepoEx()` (`openBareRepo()` for `openRepo()`).
- A rooted path that is a file fails with the same `Not a git repository: <path> (cannot change to
  '<path>': Not a directory)` message, found with the file system adapter instead of a second
  Git process; the error no longer carries that process's `exitCode` and `stderr`. The adapter
  needs the new optional `FsAdapter.isDirectory()` (the Node, Bun and Deno adapters have it),
  which tells a file from a directory without reading it; without it the spawn failure is
  reported unchanged. Worktree commands on Windows, which told a file from a directory by
  listing and reading it, use `isDirectory()` too.
- A worktree's Git directory (`<worktree>/.git`, or a directory inside it) is refused by
  `openRepo()` and `openAnyRepo()` with `NonZeroExit` (before, they returned a worktree handle
  there, on which commands failed; `openBareRepo()` keeps `NotBareRepo`, whose message now says to
  open the worktree directory; a Git directory with `core.worktree`, such as a submodule's, still
  opens), and a directory inside a bare repository (such as `<repo>.git/refs`) gives a handle whose
  `gitDir` is the repository Git found (absolute, with `\` on Windows) instead of the path, on which
  commands failed. The one probe asks `--is-inside-git-dir`, `--show-cdup` and `--git-dir` for this.
