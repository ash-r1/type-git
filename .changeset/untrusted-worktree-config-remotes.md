---
"type-git": patch
---

`openRepo(ctx, path, { untrusted: true })` checks the configuration each worktree reads: the
shared repository configuration with that worktree's own `config.worktree`, not with the
`config.worktree` of the worktree that was opened. A key such as `branch.<name>.remote`, in the
shared configuration or in a worktree's file, is refused when it names a remote that worktree
does not define, even if the opened worktree defines it. Any `remote.<name>.*` key is refused
when the repository's own configuration does not set `remote.<name>.url`, unless `<name>` is
itself a network URL (as a filtered fetch from a URL records), and so is any key of
`[remote ""]`. A directory below `worktrees` that has no `commondir` and is not a Git directory
is not read as a worktree.
