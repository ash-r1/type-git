---
'type-git': patch
---

`show()` passes `-c diff.relative=false`, like `diff()` and `hasDiff()`: from a subdirectory handle, `diff.relative=true` in the user's configuration left the changes outside the directory out of a commit's diff (`nameOnly`, `nameStatus`, `stat` or the patch) and shortened the paths.
