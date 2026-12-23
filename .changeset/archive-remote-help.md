---
"type-git": patch
---

The strict `archive` command now accepts a help word together with `--remote`, as Git 2.56 does: the server answers with its usage and exits 0. Git 2.55 and earlier made the archiver die on that argv, and the strict grammar, pinned to Git 2.56.1, no longer refuses it there.
