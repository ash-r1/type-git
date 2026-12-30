---
"type-git": patch
---

Return whole names from `worktreeList()`, `submoduleList()` and `lfsStatus()` (behavior changes):

- `worktreeList()` reads a worktree path that holds a newline whole. It used to cut the path at the newline; Git prints the path's bytes as they are (`-z` needs Git 2.36), and type-git now takes the lines before the entry's `HEAD` or `bare` line as the path, on every Git release (only a path holding a line that is `bare`, or `HEAD` and a full object name, is still cut there). `parseWorktreeList()` throws a `ParseError` for an entry whose path has no `HEAD` or `bare` line after it.
- `submoduleList()` gives `pathAndDescribe` in Git's C-quoted form (`"s\351 (v1.0)"`) when it is not valid UTF-8, as the functions that return file names do, instead of replacing the bytes with U+FFFD.
- `lfsStatus()` decodes the quoted names Git LFS reports: a name with a character outside ASCII, such as `café.bin`, used to come back as `"caf\303\251.bin"`, and now comes back as `café.bin`. A name that is not valid UTF-8 keeps Git's quoted form, also when `core.quotePath` is `false`. Each file of a rename or copy has the new `from` field, the path before it.

`lfsLsFiles()` cannot do the same: Git LFS's JSON replaces the bytes of a name that is not UTF-8 with U+FFFD. Its documentation says so and points to `lsFiles()`.
