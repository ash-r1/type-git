---
"type-git": minor
---

Add the `lock` error category. A `GitError` whose stderr says that a lock file Git needs already exists now has `category: 'lock'`: `Unable to create '<path>.lock': File exists.` (the index, refs, `packed-refs`, `shallow` and the other files Git locks the same way, also after `cannot lock ref '<ref>': `), `could not lock config file <file>: File exists`, `could not lock '<file>': File exists` (cherry-pick, revert and rebase), and the reftable backend's `cannot lock references`. Only lines that start with Git's own `fatal:` / `error:` count, so a lock in the remote repository that Git relays as `remote: error: ...` is not classified as `lock` (`remote: error: cannot lock ref ...` stays `permission`). These errors were `unknown` before, except `error: cannot lock ref '<ref>': Unable to create ...: File exists.`, which was `permission`.

`isRetryable()` returns `false` for `lock`. The lock may belong to a Git process that will release it, but it may also have been left by an aborted or crashed Git (on Windows an abort always force-terminates Git), and then no retry succeeds until it is removed. Git already waits a little for some locks itself. See "Lock files left by an abort" in docs/adapters.md for how to recover.

`GitErrorCategory` gains a member: a `switch` that checks every category exhaustively (for example with a `never` default) or a `Record<GitErrorCategory, ...>` needs a `lock` entry.
