---
"type-git": patch
---

The strict `archive` command now accepts a help word together with `--remote`, as Git 2.56 does: the server answers with its usage and exits 0, while Git 2.55 made the archiver die.
