---
'type-git': patch
---

`strict(repo).command()` for `log`, `show`, `whatchanged` and `diff-tree` now refuses a revision word that never resolves (such as `^^`, `^:` or, with `--`, `~1`) when the only `--ignore-missing` comes after it. Git reads the words in order and refuses such a word with "bad revision" as soon as it reaches it, so a later `--ignore-missing` does not skip it. An `--ignore-missing` before the word still skips it, and `shortlog`, which reads every option first, is unchanged.
