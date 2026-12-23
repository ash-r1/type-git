---
"type-git": patch
---

The strict `branch` grammar now refuses `--forked`, `--delete-merged` and `--set-upstream-to` values that no ref can name, such as an empty value, `a..b` or `x.lock` (and, for `--set-upstream-to`, revisions such as `main~1`); Git 2.56 refuses them whatever the repository holds, `--forked` while parsing and the others after it, so a help word still wins where Git lets it. With this check `branch` is fully audited against Git 2.56.1. The strict `worktree add` grammar likewise refuses an empty commit-ish, which never resolves. Refusals and behavior that the audit leaves to Git for `mv`, `apply`, `config edit`, `worktree add` and `maintenance run` now have Git 2.56.1 witnesses that run the same argv in two prepared states and reach different outcomes.
