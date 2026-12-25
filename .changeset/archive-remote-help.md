---
"type-git": patch
---

The strict `archive` command now accepts a help word (such as `-h`) after `--remote`, as Git 2.56 does: the help word is sent to the server, which answers with its usage and exits 0. (A `--help` written first, before `--remote`, never reaches the server: Git turns it into `git help`.) Git 2.55 and earlier made the archiver die on that argv, and the strict grammar, pinned to Git 2.56.1, no longer refuses it there.
