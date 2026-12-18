---
"type-git": patch
---

`lfsVersion` given something other than a context or a worktree handle now names only the functions that create worktree handles in its error, since it does not accept a bare repository.
