---
'type-git': patch
---

Refuse `lfs checkout` path patterns that make git-lfs 3.8.0 panic in every directory. git-lfs hands each operand, unsplit and untrimmed, to wildmatch, which panics on an unknown or unclosed character class (`[[:bogus:]]`, `[[:alpha`) or on a range dash at the end of a path component (`x[a-`). `repo.lfs.checkout()` and the strict `lfs checkout` grammar now refuse such an operand before running Git when no nonempty `--to` is given. Operands whose outcome depends on the directory or the platform (a `..` after the bad component, a `..` that climbs above where the operand starts, a backslash, a leading slash or a volume name such as `C:`) are still left to git-lfs. Only an ASCII character before the colon makes a volume name, as in Go, so `é:[[:bogus:]]` is refused.
