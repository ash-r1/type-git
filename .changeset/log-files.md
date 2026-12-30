---
'type-git': patch
---

Add `logFiles()`, which returns each commit with the files it changed (`files`, the same
`DiffEntry` records as `diff()` with `nameStatus`) from one `git log --name-status` call. It takes
the options of `log()` and `detectRenames` (as in `diff()`). A merge commit has no files unless
`firstParent` is given, which lists its difference from the first parent; this is the same on Git
2.25 and later, whatever `log.diffMerges` says. Paths are from the top of the working tree,
whatever `diff.relative` says, and a root commit lists its files whatever `log.showRoot` says. A file name that
is not valid UTF-8 comes back in Git's quoted form (`"caf\351.txt"`), as `diff()` returns it.
