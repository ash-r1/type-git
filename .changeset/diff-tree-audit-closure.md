---
'type-git': patch
---

Check `diff-tree` against Git 2.55.0 and record its audit. The strict API now refuses argument lists that Git always refuses: `--merge-base` with fewer than two revisions, with a range (`A..B`, `A...B`, `^A`, `A^!`, `A^-`) or with `--not`; `--ignore-missing` when every revision word is empty; and `--combined-all-paths` with `-m` or `--diff-merges=on`/`m`, which `diff-tree` does not take from `log.diffMerges`. A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted, as Git accepts it.
