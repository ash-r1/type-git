---
"type-git": patch
---

`GitError.category` of a failure caused by a lock file that already exists no longer depends on
the command or the Git release. Every error for which `isLockConflict()` is `true` (a left-over
`index.lock`, a ref, `packed-refs`, config or sequencer lock, or the reftable `cannot lock
references`) now has category `permission`, as the `GitErrorCategory` documentation describes for
file locks, unless `stderr` also holds a message of a category that is checked first (such as a
`CONFLICT (content)` line, which stays `conflict`). Before, only lines that began with `error: cannot lock ref` were `permission`, so
`branchDelete()` on a locked ref was `permission` with Git before 2.44 and `unknown` from it
(`error: could not delete reference ...`), and `branchCreate()`, `commit()` and the index lock were
`unknown`. Other `cannot lock ref` failures (such as `is at <oid> but expected <oid>`) keep their
category as before.

A failure to write a file because of `Permission denied` is `permission` on Git's own `error:`
lines as well as `fatal:` lines, in Git's lowercase wording too (`unable to create '<path>'`), and
for `could not lock config file <file>: Permission denied` and `could not lock '<file>':
Permission denied`. Lines that Git relays from the remote (`remote: error: cannot lock ref ...`,
`remote: error: unable to unlink ...`) are no longer `permission`: they are the remote's messages,
and the remote's `color.ui` setting could already color them out of the pattern.
`isRetryable()` stays `false` for all of these.
