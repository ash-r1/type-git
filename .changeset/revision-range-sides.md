---
'type-git': patch
---

Strict `log`, `show`, `whatchanged`, `diff-tree` and `shortlog` now refuse a revision range with a side that can never resolve, as Git 2.55.0 does (`bad revision`). Such a side is `:` or starts with `^`, `~` or `.`: `^..`, `..^`, `^..HEAD`, `HEAD...^`, `HEAD..~1`, `^HEAD~1..HEAD`, `....` (split into an empty side and `.`). An empty side still means `HEAD` (`HEAD^..`, `..HEAD`, `..`, `...`). The same rules as for other unresolvable names apply: the first word is checked when it starts with `^`, and every word before a `--` is checked; `--ignore-missing` skips them. A range word that contains `:` or `{` is left to Git, because the whole word may still name one object (an index path or a `^{/<text>}` search can hold `..`).
