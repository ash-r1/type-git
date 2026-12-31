---
'type-git': patch
---

An LFS `include` / `exclude` pattern made only of `/` and `\` (such as `//`) is now refused like `/` alone (behavior change). Git LFS 3 matches nothing with it and Git LFS 2 matches every file, so neither applies it as written; `//` used to be passed on.
