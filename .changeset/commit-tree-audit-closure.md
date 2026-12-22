---
'type-git': patch
---

Record the `commit-tree` audit against Git 2.56.1: every refusal site of `builtin/commit-tree.c`
is classified, and a native corpus of 557 outcomes confirms that the strict grammar accepts
exactly what Git accepts from argv. Object names, message files and signing are left to Git.
