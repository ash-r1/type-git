---
'type-git': patch
---

The strict `stash list` specification now records that Git returns the exit status of its `git log` child unchanged (from Git 2.56; Git 2.55 reported any failure as 1).
