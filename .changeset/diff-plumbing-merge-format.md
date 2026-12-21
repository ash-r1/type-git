---
'type-git': patch
---

Check the merge-format words of `diff`, `diff-files` and `diff-index` against Git 2.55.0. The strict API now refuses `--combined-all-paths` after `-m` (except in `diff-index`, where `-m` is its own flag), `--diff-merges=on` or `--diff-merges=m`, which Git refuses because these commands keep the separate merge format. For these commands and `diff-tree` the refusal now also applies when a later `-h` is present, as Git checks the merge format before it prints usage. A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted by `diff-files` and `diff-index`, as Git accepts it.
