---
"type-git": patch
---

`openRepo`, `openBareRepo` and `openAnyRepo` refuse an `untrusted` value that is not a boolean with `GitArgumentError`, before any process starts, instead of opening the repository without the untrusted checks. With `untrusted: true` they also refuse (`UnsafeRepoConfig`) a repository, or a populated submodule, when the `rebase-merge`, `rebase-apply` or `sequencer` directory of it or of one of its linked worktrees is not empty. Remove that directory to open it again. A Git directory path or linked worktree name that contains U+FFFD (as one that is not valid UTF-8 reads), and a Git directory that the file system adapter cannot read, are refused too.
