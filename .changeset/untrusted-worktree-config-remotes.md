---
"type-git": patch
---

`openRepo(ctx, path, { untrusted: true })` checks the configuration each worktree reads: the
shared repository configuration with that worktree's own `config.worktree`, not with the
`config.worktree` of the worktree that was opened. A key such as `branch.<name>.remote`, in the
shared configuration or in a worktree's file, is refused when it names a remote that worktree
does not define, even if the opened worktree defines it.
Any `remote.<name>.*` key of a remote whose `remote.<name>.url` that configuration does not set
is refused too, and a leftover directory below `worktrees` that is not a worktree is no longer
read as one.
