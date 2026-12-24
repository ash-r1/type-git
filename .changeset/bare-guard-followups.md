---
'type-git': patch
---

On a `BareRepo`, `diff()` and `hasDiff()` accept `M^@`, a merge's two parents, as a two-commit
target. `branchDelete()` on a `BareRepo` reports an aborted run as the abort instead of refusing
the name, and reports a failed branch listing as a `GitError` instead of guessing.
It also compares branch names exactly as Git prints them, so a name that ends in Unicode
whitespace (such as U+3000) is no longer mistaken for another branch when it checks whether HEAD
points to the branch.
