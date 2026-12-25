---
"type-git": minor
---

`submoduleList()` runs `git submodule status` once and returns its lines, and no longer reads `.gitmodules` or the index. Each entry has `state` (`current`, `modified`, `uninitialized` or `conflict`, from the line's first character), `commit` (absent for `conflict`, which Git prints with the null object ID) and `pathAndDescribe`, the rest of the line as Git printed it: the path, followed for a checked-out submodule by ` (<describe>)`. Git prints the path unquoted and a describe name can hold spaces and ` (`, so the two are not split. `path`, `name`, `url` and `branch` are removed from `SubmoduleInfo`. When `git submodule status` fails (for example for a gitlink that `.gitmodules` does not map) it throws instead of returning `[]`.
