---
"type-git": patch
---

`openRepo(ctx, path, { untrusted: true })` checks the `config.worktree` of each worktree with the
shared repository configuration and that file, not with the `config.worktree` of the worktree
that was opened. A remote that only the opened worktree defines no longer counts as configured
for another worktree's `branch.<name>.remote` and similar keys.
