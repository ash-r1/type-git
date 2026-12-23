---
'type-git': patch
---

`log()`, `show()`, `branchList()`, `branchCurrent()`, `branchCreate()`, `branchDelete()`,
`branchRename()`, `tagList()`, `tagCreate()`, `tagDelete()`, `tagShow()`, `revListCount()`,
`symbolicRef()`, `refExists()` and `isAncestor()` now accept a `BareRepo` as well as a
`WorktreeRepo`, since Git runs them without a work tree. `diff()` and `hasDiff()` accept a
`BareRepo` for two commits (`'A..B'`, `'A...B'`, `'R^!'`, `'R^-<n>'`) or with `staged` and one
revision; a single revision without `staged`, no target, or `mergeBase` without `staged` is a type
error there (and a `GitArgumentError` for a target that is not a literal), because Git would
compare with the missing work tree. A `Repo` handle of either kind takes the same forms. With `staged`, two commits are a type error (and a
`GitArgumentError` for a target that is not a literal), as Git refuses them with its usage.
On a `BareRepo`, `branchDelete()` refuses the branch that `HEAD` points to, also through any link of
HEAD's symbolic-ref chain or a name such as `topic@{u}` that expands to it, which Git would delete there (even with `-d`) and leave
`HEAD` unborn.
