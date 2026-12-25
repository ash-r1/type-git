---
"type-git": minor
---

`submoduleList()` returns what `git submodule status` prints and no longer reads `.gitmodules`. Each entry has `path`, `commit`, `state` (`current`, `modified`, `uninitialized` or `conflict`, from the line's first character) and `describe` when Git prints one; a conflicted submodule has no `commit` (Git prints the null object ID for it); `name`, `url` and `branch` are removed from `SubmoduleInfo`. When `git submodule status` fails (for example for a gitlink that `.gitmodules` does not map) it throws instead of returning `[]`.
