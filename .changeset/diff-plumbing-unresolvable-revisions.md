---
'type-git': patch
---

Strict `command()` now refuses, for `diff-index` and `diff-files`, an option word that follows a revision word that never resolves (`~1`, `:`, `^^`, a range with such a side) or a bare `..` without `--`, as `log`, `show` and `diff-tree` already do. Both commands hand every word, their own options included, to `setup_revisions` first, so Git dies there: with `--` as a bad revision, and without it because the word starts the paths and a later option must come before them. An `--ignore-missing` before the word still skips it.
