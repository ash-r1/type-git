---
'type-git': patch
---

Make the LFS functions behave like the `git lfs` commands they run (behavior changes):

- `lfsPush` no longer adds `--all` on its own. Like `git lfs push <remote> <ref>`, a push of a ref now skips the objects that a remote-tracking ref of the remote already reaches; the new `all` option sends `--all` and pushes every object reachable from the ref (or from all local branches and tags without `ref`). With `objectId`, only the given objects are pushed and `all` is not sent. A call with neither `ref`, `all` nor `objectId` is now refused by git-lfs 3 (`At least one ref must be supplied without --all`), and pushes nothing under git-lfs 2, instead of pushing every local ref.
- The `GitError` message of a failed `lfsFetch` now starts with the reasons git-lfs prints before its closing `failed to fetch some objects from '<url>'` line (one `[<oid>] ...` line per object, or the batch or transfer error), which it used to drop; `lfsPull` and `lfsPush` get the same shape, with past twenty reasons counted. git-lfs's warning that the server has no locking API is no longer taken as the message of a failed push.
- An object the LFS server does not have (`[<oid>] ...: [404] ...` in the batch response) now has `category` `'lfs'` instead of `'unknown'`, and `isRetryable()` is `false` for it.
- `lfsLsFiles` entries have a new `downloaded` field: whether the object is in the local LFS store, which tells a fetched but not checked-out file from a pointer with no object.
