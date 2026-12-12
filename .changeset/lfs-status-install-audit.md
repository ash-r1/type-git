---
"type-git": patch
---

Audit `lfs status`, `lfs ls-files`, `lfs install`, `lfs install hooks`, `lfs uninstall` and `lfs uninstall hooks` against git-lfs 3.8.0. The strict grammar of `lfs ls-files` now refuses `--all` as the reference operand and an empty single reference, both of which git-lfs refuses. It also refuses a reference that starts with a dash, even after `--`: git-lfs passes the reference to `git ls-tree` and `git rev-list --stdin`, where such a word is read as an option or a pseudo-option such as `--branches` instead of a revision. A native corpus of 2889 git-lfs 3.8.0 runs covers the option and operand grammar of the six commands.
