---
"type-git": minor
---

Add the `lock` error category. A `GitError` whose stderr says that a lock file Git needs already exists now has `category: 'lock'`: `Unable to create '<path>.lock': File exists.` (the index, refs, `packed-refs`, `shallow` and the other files Git locks the same way, also after `cannot lock ref '<ref>': `), `could not lock config file <file>: File exists`, and the reftable backend's `cannot lock references`. Only Git's own `fatal:` / `error:` lines count, so a lock in the remote repository (`remote: error: ...`) is not classified as `lock`. `cannot lock ref '<ref>': Unable to create ...: File exists.` was `permission` before.

`isRetryable()` returns `false` for `lock`. The lock may belong to a Git process that will release it, but it may also have been left by an aborted or crashed Git (on Windows an abort always force-terminates Git), and then no retry succeeds until it is removed. Git already waits a little for some locks itself. See "Lock files left by an abort" in docs/adapters.md for how to recover.

`GitErrorCategory` gains a member: a `switch` that checks every category exhaustively (for example with a `never` default) or a `Record<GitErrorCategory, ...>` needs a `lock` entry.
