---
'type-git': patch
---

**Behavior change: `branchDelete()` now deletes the branch HEAD points to in a bare repository, as `git branch -d` does.** It runs `git branch -d|-D` once and no longer reads HEAD first in a bare repository, where it used to throw a `GitArgumentError` instead of deleting that branch. Git deletes it there, usually even without `force` (unless the branch has an upstream it is not merged into), and leaves HEAD unborn: `log()` then fails because the branch has no commits, and a clone gets an empty work tree. A bare repository keeps no reflog by default; read the branch's commit first if you may want it back, and restore the branch with `git update-ref refs/heads/<name> <commit>` before `git gc` prunes the commit (see the `branchDelete()` description).

To keep the previous protection, call the new `branchDeleteEx()` instead: it takes the same arguments, refuses to delete the branch HEAD points to in a bare repository with the same checks as before, and otherwise runs `branchDelete()`.
