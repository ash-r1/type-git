---
'type-git': patch
---

Return what Git already prints instead of `void`, still from one Git process:

- `stashPush()` returns `{ saved }`: `true` when Git saved an entry, `false` when there were no
  local changes to save (Git exits with 0 then, and popping `stash@{0}` would take an older entry),
  and `undefined` with `quiet`.
- `stashPop()` and `stashDrop()` return `{ dropped }`, the object ID of the stash commit Git
  dropped, which `stashStore()` can store again until it is garbage-collected.
- `lfsPush()` with `dryRun` returns the objects Git LFS lists (`{ oid, path }`), and `undefined`
  without it. Git LFS lists them without asking the server which it already has.

The stash results are read from Git's untranslated messages, whatever the context's translation
setting is.
