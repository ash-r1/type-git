---
"type-git": patch
---

`openRepo`, `openBareRepo` and `openAnyRepo` refuse an `untrusted` value that is not a boolean with `GitArgumentError`, before any process starts, instead of opening the repository without the untrusted checks. With `untrusted: true` they also refuse (`UnsafeRepoConfig`) a repository, or a populated submodule, whose `rebase-merge`, `rebase-apply` or `sequencer` directory is not empty, that is one with a rebase, `am`, cherry-pick or revert in progress.
