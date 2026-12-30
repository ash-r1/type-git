---
"type-git": patch
---

**Behavior change: `lfsLock()`, `lfsUnlock()` and `lfsLocks()` now run with the `'disabled'` LFS mode too.** They used to refuse (`lfsLock()` threw a plain `Error('LFS is disabled')`) or return without running Git LFS (`lfsUnlock()` did nothing and `lfsLocks()` returned `[]`, as if no file were locked), although `git lfs lock`, `unlock` and `locks` work in any repository. Locks live on the LFS server and do not depend on LFS objects or the smudge filter, so they now run as `git lfs` would, and `lfsLocks()` checks its options in that mode as well. The other LFS functions keep returning without running Git LFS in that mode; the `LfsMode` description now lists them.
