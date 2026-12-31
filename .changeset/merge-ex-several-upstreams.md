---
"type-git": patch
---

Fix `mergeEx()`'s `fastForward` without a branch when the current branch has several `branch.<name>.merge` values. A `post-merge` hook that pointed a ref at the new merge commit made it `true` for a merge commit, and a value that is a commit ID rather than a ref made it `false` after Git fast-forwarded to that commit. With several values, `mergeEx()` now reads, before the merge, the commits that the refs and the values name (for an annotated tag, which a fetch refspec can map an upstream to, the commit it tags), and reports a fast-forward when the new HEAD is one of them; the merge commit a merge makes is new, so it is not among them (unless it is identical to an earlier commit that a ref names, as with fixed commit dates). Every `mergeEx()` without a branch now reads the current branch and its `branch.<name>.merge` values before the merge. With a single value nothing changes: the new HEAD is compared with `@{upstream}`.
