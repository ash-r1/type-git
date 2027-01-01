---
'type-git': patch
---

**Behavior change:** a `GitError` message keeps more of what Git prints beside the line it is read from. A merge, pull, `stash pop` or `stash apply` that stops on conflicts names every conflicted path (one `CONFLICT (...)` line each), not only the first; a rebase, cherry-pick or revert that `could not apply` a commit adds the `CONFLICT (...)` lines of the paths behind it; a `stash pop` that fails adds Git's `The stash entry is kept in case you need it again.`; and a commit refused for want of a name or email starts with `Author identity unknown: ` (or `Committer identity unknown: `). The `category` and the refusal checks do not change.
