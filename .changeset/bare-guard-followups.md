---
'type-git': patch
---

On a `BareRepo`, `diff()` and `hasDiff()` accept `M^@`, a merge's two parents, as a two-commit
target. `branchDelete()` on a `BareRepo` reports an aborted run as the abort instead of refusing
the name, and no longer folds case when listing the branch fails.
