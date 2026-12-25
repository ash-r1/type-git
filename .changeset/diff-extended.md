---
"type-git": minor
---

Add `diffExtended(repo, target, opts)`, the first of the `Extended` functions: they may run Git more than once and put a result together, while the plain function (`diff()`) runs Git once and returns what it printed. `diffExtended()` returns each changed path with its status (renames and copies with the old path and similarity) and its added and deleted line counts (`binary: true` instead for a binary file), from `git diff --name-status -z` and `git diff --numstat -z` with the same selection; `withPatch: true` adds the patch from a third call. The output-format options of `diff()` are refused, since `diffExtended()` sets them itself.
