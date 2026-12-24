---
"type-git": patch
---

Add `GitError.isLockConflict()`. It returns `true` when Git failed because a lock file it needs already exists: `Unable to create '<path>.lock': File exists.` (the index, refs, `packed-refs`, `shallow` and the other files Git locks the same way, also after `cannot lock ref '<ref>': `), `could not lock config file <file>: File exists`, `could not lock '<file>': File exists` (cherry-pick, revert and rebase), and the reftable backend's `cannot lock references`. Only lines that start with Git's own `fatal:` / `error:` count, so a lock in the remote repository that Git relays as `remote: error: ...` does not. `category` is unchanged.

`isRetryable()` stays `false` for these errors. The lock may belong to a Git process that will release it, but it may also have been left by an aborted or crashed Git (on Windows an abort always force-terminates Git), and then no retry succeeds until it is removed; Git already waits a little for some locks itself. docs/adapters.md now has a "Lock files left by an abort" section on which locks an abort can leave and how to recover.
