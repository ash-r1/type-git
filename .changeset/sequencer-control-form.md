---
'type-git': patch
---

`cherryPick()` and `revert()` take a control action alone: `cherryPick(repo, { continue: true })`, `revert(repo, { abort: true })` (also `skip` and `quit`), as `merge(repo, { abort: true })` does. Before this the commits argument had to be given, as an empty list, although Git takes no commits with these actions. The commits form with control options still works.

`cherryPick()` and `revert()` with `continue` run `git -c core.editor=: … --continue`, as `merge()` and `rebase()` already do, so the resolved step is committed with the prepared message instead of waiting for an editor (Git 2.25 opens one for `cherry-pick --continue` even without a terminal, so the call hung).

`skip` runs with the same option, so a sequence started with `edit: true` opens no editor for its later steps; `edit` edits a message only through a `GIT_EDITOR` passed in `env`.
