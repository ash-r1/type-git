---
'type-git': patch
---

Audit `mv` against Git 2.56.1 again. Git 2.56 refuses a destination below a symbolic link, or
one whose parent directory is missing or not a directory, before it moves anything. These
refusals depend on the work tree, so they are left to Git; the native path-command corpus now
covers the missing and non-directory parents and runs on Git 2.56.1.
