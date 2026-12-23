---
'type-git': patch
---

Record the `write-tree` audit against Git 2.56.1: every refusal site of `builtin/write-tree.c` is
classified, and a native corpus of 229 outcomes confirms that the strict grammar accepts exactly
what Git accepts from argv. A `--prefix` that names no directory of the index is left to Git.
