---
"type-git": patch
---

`worktreeList()` now returns `lockReason` (the reason given to `worktree lock --reason`) and `prunableReason` (Git's reason, such as `gitdir file points to non-existent location`) when Git lists one (Git 2.31 and later). Previously both were dropped. The documentation of `head` now says that Git prints all zeros for a branch with no commit yet.

Strict `command('branch' | 'tag', ...)`: when a bare `--contains`, `--merged`, `--points-at` (and the other LASTARG_DEFAULT options) is followed by another token, a problem in an earlier word, such as an unknown option or an invalid integer, is now reported first, as Git reports it. The call is refused either way.

Documentation: `GitError.pushRejections()` also works with `localizedMessages: true`, because Git does not translate the ` ! [rejected]` lines; the previous text said otherwise. `clean()` now states in its public documentation that a valid name that is itself C-quoted text reads the same as a name that is not valid UTF-8.
