---
'type-git': patch
---

`cherryPick()` and `revert()` take a control action alone: `cherryPick(repo, { continue: true })`, `revert(repo, { abort: true })` (also `skip` and `quit`), as `merge(repo, { abort: true })` does. Before this the commits argument had to be given, as an empty list, although Git takes no commits with these actions. The commits form with control options still works.
