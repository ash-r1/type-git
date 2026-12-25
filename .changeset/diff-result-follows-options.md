---
"type-git": minor
---

`diff()` returns what the options ask for and nothing else. Without `nameOnly` or `nameStatus` the result is `{ raw }`, Git's output as printed for the options (the patch by default, or the `stat`, `numstat`, ... text); it no longer carries an empty `files` array that looked like "no changes". `nameStatus` gives `{ files }`, and `nameOnly` gives the paths as before. The new types `DiffOutput` and `DiffNameStatus` name the two object forms, and `DiffResult` is now their union. The `additions` and `deletions` fields of `DiffEntry`, which were never set, are removed. For a combined diff (a merge commit against all its parents, such as `<merge>^!`), `nameStatus` throws a `ParseError` that says so only when Git prints a path with one status per parent (`MM`); when no path differs from every parent, Git prints nothing and `files` is empty.
