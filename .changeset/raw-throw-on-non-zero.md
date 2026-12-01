---
"type-git": patch
---

`git.raw()`, `TypeGit#raw()`, `repo.raw()` and `bareRepo.raw()` accept `throwOnNonZero: true` (new `RawExecOpts`
type). With it, a non-zero exit, a cancelled call, or a call killed by a signal throws the same
`GitError` a typed operation would (`kind`, `category`, and `context.argv` / `exitCode` /
`stdout` / `stderr` / `workdir` / `gitDir`) instead of returning the result. Without it, `raw()`
still returns every result. A non-boolean value throws `GitArgumentError`.
