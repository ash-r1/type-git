---
"type-git": patch
---

`GitError.category` of a failure caused by a file lock no longer depends on the command or the
Git release. Every error for which `isLockConflict()` is `true` (a left-over `index.lock`, a ref,
`packed-refs`, config or sequencer lock, or the reftable `cannot lock references`) now has
category `permission`, as the `GitErrorCategory` documentation describes for file locks. Before,
only lines that began with `error: cannot lock ref` were `permission`, so `branchDelete()` on a
locked ref was `permission` with Git before 2.44 and `unknown` from it (`error: could not delete
reference ...`), and `branchCreate()`, `commit()` and the index lock were `unknown`. A failure to
write a lock file (`Permission denied`) is `permission` on `error:` lines as well as `fatal:`
lines, including `could not lock config file <file>: Permission denied`. A lock in the remote
repository that Git relays as `remote: error: cannot lock ref ...` is no longer `permission`: it
is the remote's message, and the remote's `color.ui` setting colored it out of the pattern anyway.
`isRetryable()` stays `false` for all of these.
