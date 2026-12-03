---
'type-git': patch
---

Add `probeBare: false` to the `open` / `openRaw` / `openBare` options. Opening first runs `git -C <path> rev-parse --is-bare-repository`, where Git applies `safe.directory` and `safe.bareRepository`, and on failure falls back to `git --git-dir <path> rev-parse --is-bare-repository`. Git trusts an explicit `--git-dir`, so that fallback opens a bare repository the first probe refused (for example one owned by another user, or one refused by `safe.bareRepository=explicit`). With `probeBare: false` the fallback is skipped and such a path fails with `NonZeroExit` (`Not a git repository: <path> (<first probe's fatal: line>)`, with that probe's `exitCode` and `stderr`). The default is unchanged. A non-boolean `probeBare` throws `GitArgumentError`.

Opening a non-bare Git directory (such as `<worktree>/.git`) that the `git -C <path>` probe refuses, for example for dubious ownership, now fails with `NonZeroExit` (`Not an openable repository: <path> (<first probe's fatal: line>)`) instead of `open` / `openRaw` returning a `WorktreeRepo` whose commands all failed the same way, and instead of `openBare` failing with `NotBareRepo`.
