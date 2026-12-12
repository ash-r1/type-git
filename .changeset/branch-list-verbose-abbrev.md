---
'type-git': patch
---

`repo.branch.list()` now honors `verbose` and `abbrev`, which it used to accept and ignore: its fixed `--format` replaces the columns that `-v` and `--abbrev` control in `git branch`. With `verbose: true` each `BranchInfo` carries `subject`, the subject of the tip commit that `git branch -v` shows, with its whitespace kept (the upstream is already returned as `upstream` and `gone`). `abbrev` now sets the length of `BranchInfo.commit`, with or without `verbose`, the way `git branch -v --abbrev=<n>` does: `0` returns the full object name, a value below 4 (negative included) means 4, a value longer than the object name returns all of it, and the name is longer when a shorter prefix would be ambiguous. An `abbrev` that is not a 32-bit integer throws `GitArgumentError`; Git would refuse a fraction and wrap a larger value.
