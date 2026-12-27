---
'type-git': patch
---

Two optional result fields, with every existing field unchanged:

- `remoteList()` sets `pushUrls`, every URL `git push` pushes to (each `pushurl`, or each `url` when the remote has none), in Git's order. `pushUrl` still holds the last one.
- `branchList()` sets `ref`, the full ref name (`refs/heads/...` or `refs/remotes/...`), so that with `all` a local branch and a remote-tracking branch of the same `name` can be told apart. The detached-HEAD record has none.
