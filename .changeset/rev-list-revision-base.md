---
"type-git": patch
---

strict `command()` now refuses the `rev-list` revision words that Git always refuses, as it already did for `log`. With a `--`, every earlier word is a revision, so a word starting with `~` or `.`, a lone `:` or `^`, a range with such a side, or a bad `^-<n>` parent number is refused; `--ignore-missing` before the word allows all of these except the bad parent number. Without `--`, only the first word is checked this way, because Git may try a later one as a path. An option word after a word that never resolves, or after a bare `..`, is refused too (for example `rev-list ~1 --all`).
