---
'type-git': patch
---

Optional result fields and an option, with every existing field and default result unchanged:

- `remoteList()` sets `pushUrls`, every URL `git push` pushes to (each `pushurl`, or each `url` when the remote has none), in Git's order. `pushUrl` still holds the last one.
- `branchList()` sets `ref`, the full ref name (`refs/heads/...` or `refs/remotes/...`), so that with `all` a local branch and a remote-tracking branch of the same `name` can be told apart. The detached-HEAD record has none.
- `worktreeList()` takes `includeBare`: with it, the bare repository itself, which Git lists with no HEAD, is returned too, as `{ path, bare: true }` (`BareWorktree`). Without it the result is unchanged, and so is its type when the options are left out or written without `includeBare` (as `{}`); a `WorktreeListOpts` variable, or an `includeBare` that is only known to be a `boolean`, types the result as `(Worktree | BareWorktree)[]`.
