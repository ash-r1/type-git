---
'type-git': patch
---

Check `diff-tree` against Git 2.55.0 and record its audit. The strict API now refuses argument lists that Git always refuses: `--merge-base` with fewer than two revisions, with more than two plain revisions before `--`, or with a revision that starts with `^` when that word is known to be a revision (before `--`, or the first word; without `--` a later word can be a path); `--ignore-missing` when every revision word is empty (even with `--default`); and `--combined-all-paths` with `-m` or `--diff-merges=on`/`m`, which `diff-tree` does not take from `log.diffMerges`. It also refuses `--not` together with `--merge-base` in any order, although Git accepts a `--not` that no revision follows (a restriction). A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted, as Git accepts it.

The dynamic argument type `GitCommandArgument<C>` keeps the allowed-value lists of commands whose only parser exits are sole completion words (such as `diff`, `diff-tree` and `check-ref-format`): such an exit cannot skip a value check, so those values are no longer widened to plain strings.
