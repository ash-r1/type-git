---
'type-git': patch
---

`strict(repo).command('shortlog', ...)` now refuses `--single-worktree`, `--stdin`, `--filter` and `--no-filter`, as Git does. shortlog reads its options with `parse_revision_opt`, which passes only the pseudo revision arguments (such as `--all` and `--not`) on to `setup_revisions`, so Git rejects these setup_revisions-only options as unknown.
