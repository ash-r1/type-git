---
'type-git': patch
---

`show()` `object`, `merge()` `branch`, `branchDelete()` `name`, `branchRename()` `oldName` and `branchSetUpstream()` `upstream` refuse an empty string with `GitArgumentError` before Git runs. Git refuses each of them in every repository (`git show ''`: ambiguous argument; `git merge ''`: not something we can merge; `git branch -d ''` and `git branch -m '' <new>`: no such branch; `git branch --set-upstream-to= <branch>`: no such upstream), so these calls failed before as a `GitError` from Git. The empty `branch` of `branchSetUpstream()` is still forwarded: `git branch --set-upstream-to=<upstream> ''` sets the upstream of the current branch.
