---
'type-git': patch
---

`nameRev()` and `describe()` pass an empty pattern to Git instead of refusing it with a message that said Git rejects it. Git accepts them: an empty `refs` pattern (nameRev) matches no ref, so the commit is not named and `nameRev()` returns `undefined`; an empty `match` pattern (describe) matches no tag (with `all`, no ref); an empty `exclude` pattern excludes nothing in either. `worktreeLock()` passes an empty `reason` to Git (`--reason ''`) instead of dropping it, as `worktreeAdd()` passes an empty `lockReason`; Git records an empty reason, as for a lock without one. `submoduleSetBranch()` with `default` names the likely causes when Git fails without a message, which `git submodule set-branch --default` does when the submodule has no branch set (and, on some Git versions, in a few other cases), instead of reporting only the exit code.
