---
"type-git": patch
---

Audit `lfs status`, `lfs ls-files`, `lfs install`, `lfs install hooks`, `lfs uninstall` and `lfs uninstall hooks` against git-lfs 3.8.0. A native corpus of 3092 git-lfs 3.8.0 runs covers the option and operand grammar of the six commands.

The strict grammar of `lfs ls-files` now refuses:

- `--all` as the reference operand, which git-lfs refuses.
- An empty single reference without `--deleted`, which git-lfs refuses.
- A reference that starts with a dash, even after `--`.
- A reference that holds a line feed.

git-lfs passes the references to `git ls-tree` and, as lines, to `git rev-list --stdin`, where such words are read as an option or a pseudo-option such as `--branches` instead of a revision. `repo.lfs.lsFiles({ ref })` now also refuses a reference with a line feed.

The strict grammar of `lfs install` and `lfs uninstall` refuses a first operand `hooks` before `--`. cobra would run the `hooks` subcommand instead, or reject the parent command's flags. It also refuses an empty first operand before `--`, because cobra skips empty words when it looks for the subcommand.
