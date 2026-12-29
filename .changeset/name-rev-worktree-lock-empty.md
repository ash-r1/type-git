---
'type-git': patch
---

`nameRev()` passes an empty `refs` or `exclude` pattern to Git instead of refusing it with a message that said Git rejects it. Git accepts both: an empty `refs` pattern matches no ref, so the commit is not named and `nameRev()` returns `undefined`; an empty `exclude` pattern excludes no ref. `worktreeLock()` passes an empty `reason` to Git (`--reason ''`) instead of dropping it, as `worktreeAdd()` already passes an empty `lockReason`; Git records an empty reason, as for a lock without one.
