---
"type-git": minor
---

`mergeEx()` reports the paths left conflicted when a merge succeeds but re-applying its autostash (`autostash: true` or `merge.autostash`) does not. Git exits 0 and keeps the stash entry in that case, so the result used to be a plain success; it now carries the paths in `autostashConflicts`, read from `git status --porcelain=v2` after the merge.
