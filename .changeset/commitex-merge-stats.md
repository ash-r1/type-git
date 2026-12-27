---
'type-git': patch
---

`commitEx()` now counts a merge commit's `filesChanged`, `insertions` and `deletions` against its
first parent (what the merge brought into the branch, as `git merge` prints in its summary)
instead of returning 0. It runs as many Git commands as before: `git rev-parse` also lists the
parents, and `git diff-tree` compares the first parent with the new commit.
