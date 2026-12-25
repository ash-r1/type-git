---
"type-git": patch
---

A bare repository handle opened with `literalPathspecs: true` or an `lfs` mode keeps them, as a
worktree handle does, so a worktree that `worktreeAdd` creates from it at run time (its type
takes a worktree handle) reads pathspecs literally and uses that LFS mode.
