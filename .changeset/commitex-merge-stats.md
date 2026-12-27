---
'type-git': patch
---

`commitEx()` now counts a merge commit's `filesChanged`, `insertions` and `deletions` against its
first parent (what the merge brought into the branch, as `git merge` prints in its summary)
instead of returning 0. It still runs the same Git commands; `git diff-tree` gets `-m`, and only
the first parent's diff is read.
