---
'type-git': patch
---

`log()`, `show()`, `branchList()`, `branchCurrent()`, `branchCreate()`, `branchDelete()`,
`branchRename()`, `tagList()`, `tagCreate()`, `tagDelete()`, `tagShow()`, `revListCount()` and
`symbolicRef()` now accept a `BareRepo` as well as a `WorktreeRepo`, since Git runs them without
a work tree. `diff()` and `hasDiff()` accept a `BareRepo` for a range target (`'A..B'`,
`'A...B'`) or with `staged`; a single revision without `staged`, no target, or `mergeBase`
without `staged` is a type error there (and a `GitArgumentError` for a target that is not a
literal), because Git would compare with the missing work tree.
