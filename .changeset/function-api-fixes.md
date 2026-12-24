---
'type-git': patch
---

Fix function API defects found in a review.

- `merge(repo, '', { continue: true })` and `rebase(repo, { continue: true })` no longer stop at an editor that cannot start without a terminal: Git commits the message it prepared, as if saved unchanged (the rebase apply backend commits it unchanged). For a merge with `commit.cleanup` set to `whitespace` or `verbatim`, the commit uses `strip` so that Git's comment lines are not kept. A `GIT_EDITOR` passed in the context's `env` still runs; `core.editor`, `VISUAL` and `EDITOR` are not used.
- A conflict reported by `rebase` (and `cherryPick` and `revert`), which Git prints on standard output, now gives `GitError.category` `conflict` instead of `unknown`.
- `show()` passes `--no-color`, so `color.ui=always` in the user's configuration no longer puts escape codes in the result.
- `branchList` with both `all` and `remotes` lists local and remote branches; it used to list only the remote ones.
- Error messages name the functions (`branchList: ...`, `lfsPush: ...`) instead of method names from before the function API (`branch.list: ...`).
