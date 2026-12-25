---
"type-git": patch
---

A bare repository opened with `literalPathspecs: true` or an `lfs` mode keeps them, so a worktree
that `worktreeAdd` creates from it reads pathspecs literally and uses that LFS mode, as one
created from a worktree handle does.
