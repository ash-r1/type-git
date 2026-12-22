---
"type-git": patch
---

The strict `branch` grammar now refuses an empty `--delete-merged` pattern, which Git 2.56 refuses after parsing whatever the repository holds; a help word anywhere in argv still prints help first. With this check `branch` is fully audited against Git 2.56.1. The strict `worktree add` grammar likewise refuses an empty commit-ish, which never resolves. Refusals that the audit leaves to Git for `mv`, `apply`, `config edit`, `worktree add` and `maintenance run` now have Git 2.56.1 witnesses showing that the same argv is refused in one state and accepted in another.
