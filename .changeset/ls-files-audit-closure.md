---
'type-git': patch
---

Audit `ls-files` against Git 2.55.0. The strict `command()` now refuses an empty path and an empty `--with-tree`, which Git refuses in every repository.
