---
'type-git': patch
---

`diffEx()` with `relative` no longer rejects with a `ParseError` during a merge conflict: Git prints the `--numstat` record of an unmerged path from the top of the working tree while `--name-status` gives it relative, and the two are now paired. `cherryPick()`, `revert()` and `merge()` refuse two control actions together (such as `{ abort: true, continue: true }`) in the types, as Git refuses them. The `commitDryRun()` documentation lists the unmerged codes, `AA` and `DD` included.
