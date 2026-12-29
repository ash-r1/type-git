---
"type-git": patch
---

strict `command()` now refuses the `rev-list` revision words that Git always refuses before `--`, as it already did for `log`: a word starting with `~`, `:`, a lone `^`, a range with such a side, or a bad `^-<n>` parent number. `--ignore-missing` before the word still allows it.
