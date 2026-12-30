---
'type-git': patch
---

`lsFiles()` refuses `directory` without `others` or `killed`, and `noEmptyDirectory` without `directory`, in the types too, as it already did at runtime: Git ignores them there.
