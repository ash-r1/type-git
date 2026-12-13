---
"type-git": patch
---

Audit `lfs status`, `lfs ls-files`, `lfs install`, `lfs install hooks`, `lfs uninstall` and `lfs uninstall hooks` against git-lfs 3.8.0. A native corpus of 3166 git-lfs 3.8.0 runs covers the option and operand grammar of the six commands.

The strict grammar of `lfs ls-files` now refuses:

- `--all` as the reference operand, which git-lfs refuses.
- An empty single reference without `--deleted`, which git-lfs refuses.
- A reference that starts with a dash, even after `--`.
- A reference that holds a line feed.

git-lfs passes the references to `git ls-tree` and, as lines, to `git rev-list --stdin`, where such words are read as an option or a pseudo-option such as `--branches` instead of a revision. `repo.lfs.lsFiles({ ref })` now also refuses a reference with a line feed.

The strict grammar of `lfs install` and `lfs uninstall`, at runtime and at the type level, refuses `hooks`, an empty word and a lone `-` as an operand before `--`, wherever it stands and with or without `--help`. Before cobra parses any flag, it looks for a subcommand among the words before `--`. It skips empty words, a lone dash and the word after a flag it does not know to be boolean, such as `--help`. So these operands can make git-lfs run the `hooks` subcommand instead, or reject the parent command's flags. The same check covers the other git-lfs commands with subcommands (`lfs ext`, `lfs logs` and `lfs migrate`).
