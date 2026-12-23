---
'type-git': patch
---

On a `BareRepo`, `diff()` and `hasDiff()` accept `M^@`, a merge's two parents, as a two-commit
target. `branchDelete()` on a `BareRepo` reports an aborted run as the abort instead of refusing
the name, and reports a failed branch listing as a `GitError` instead of guessing.
