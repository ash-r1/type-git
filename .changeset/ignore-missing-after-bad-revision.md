---
'type-git': patch
---

`strict(repo).command()` for `log`, `show`, `whatchanged` and `diff-tree` now refuses a revision word that never resolves (such as `^^`, `^:`, `:` or `~1`) when the only `--ignore-missing` comes after it. Git reads the words in order: with `--` it refuses such a word with "bad revision" as soon as it reaches it, and without `--` it reads the word and everything after it as paths, so the later `--ignore-missing` is refused as an option after a non-option argument. An `--ignore-missing` before the word still skips it, and `shortlog`, which reads every option first, is unchanged.
