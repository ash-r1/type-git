---
'type-git': patch
---

Close the `ls-remote` audit against Git 2.55.0. Strict `ls-remote` now refuses, unless
`--get-url` is given, a `--sort` key that ref-filter cannot parse. `git.lsRemote()` and
`repo.lsRemote()`, on worktree and bare repositories, check the sort key before running Git too.
