---
'type-git': patch
---

Read branch names, diff paths and the `commitEx()` subject the same way whatever the configuration and the handle's directory:

- `branchList()` returns each branch's own name and upstream: a branch `foo` no longer reads `heads/foo` when a tag `foo` exists, a local branch named like a remote-tracking branch no longer reads `heads/...` (nor its upstream `remotes/...`), and `refs/remotes/origin/HEAD` reads `origin/HEAD` instead of `origin`. An upstream outside `refs/heads/` and `refs/remotes/` is returned as its full ref name (`refs/foo/bar`, not `foo/bar`).
- `branchCurrent()` (and the `branch` of `commitEx()`) returns `foo` instead of `heads/foo` when a tag or another ref has the same short name. A HEAD that points outside `refs/heads/` is returned as its full ref name.
- `diff()` and `hasDiff()` pass `-c diff.relative=false`: from a subdirectory handle, `diff.relative=true` in the user's configuration left out every change outside the directory (so `hasDiff()` could answer `false` for a modified file) and shortened the paths.
- `commitEx()` reads the subject with `--encoding=UTF-8` and keeps its leading whitespace: `i18n.logOutputEncoding` turned a non-ASCII subject into replacement characters.
