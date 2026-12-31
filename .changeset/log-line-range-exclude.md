---
'type-git': patch
---

`logLineRange()` takes the ref selectors `all`, `branches`, `tags`, `remotes` and `glob`, and
`exclude`, instead of refusing them. Git digs the line ranges from one starting point: when the selectors
(with `ref`) give two or more, Git fails with "More than one commit to dig from" (so `all`, which
gives `HEAD` and its branch, nearly always fails), and when they match nothing, with "No commit
specified?"; the `GitError` reports Git's reason. `exclude` narrows the selectors, and without one Git ignores it. Behavior
change: `log()` passes `exclude` to Git also when no selector is set; Git ignores it there, so the
result is the same.
