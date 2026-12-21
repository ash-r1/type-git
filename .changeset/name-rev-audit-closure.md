---
'type-git': patch
---

Record the `name-rev` audit against Git 2.55.0: every refusal site of `builtin/name-rev.c` is
classified, and a native corpus of 1,071 outcomes confirms that the strict grammar accepts exactly
what Git accepts from argv. A name that `--no-undefined` cannot describe is left to Git.
