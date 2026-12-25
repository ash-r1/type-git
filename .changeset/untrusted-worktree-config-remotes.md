---
"type-git": patch
---

`openRepo(ctx, path, { untrusted: true })` checks the configuration each worktree reads: the
shared repository configuration with that worktree's own `config.worktree`, not with the
`config.worktree` of the worktree that was opened. A key such as `branch.<name>.remote`, in the
shared configuration or in a worktree's file, is refused when it names a remote that worktree
does not define, even if the opened worktree defines it.
