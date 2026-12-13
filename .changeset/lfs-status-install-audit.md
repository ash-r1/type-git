---
"type-git": patch
---

Audit `lfs status`, `lfs ls-files`, `lfs install`, `lfs install hooks`, `lfs uninstall` and `lfs uninstall hooks` against git-lfs 3.8.0. A native corpus of 3169 git-lfs 3.8.0 runs covers the option and operand grammar of the six commands.

The strict grammar of `lfs ls-files` now refuses:

- `--all` as the reference operand, which git-lfs refuses.
- An empty single reference without `--deleted`, which git-lfs refuses.
- A reference that starts with a dash, even after `--`.
- A reference that holds a line feed.

git-lfs passes the references to `git ls-tree` and, as lines, to `git rev-list --stdin`, where such words are read as an option or a pseudo-option such as `--branches` instead of a revision. `repo.lfs.lsFiles({ ref })` now also refuses a reference with a line feed.

The strict grammar of `lfs install` and `lfs uninstall`, at runtime and at the type level, refuses `hooks` as any operand, before or after `--`, with or without `--help`. Before cobra parses any flag, it looks for a subcommand among the words of the command line. It skips empty words and a lone `-`, and it takes the word after a flag it does not know to be boolean, such as `--help`, as that flag's value, even when the word is `--`. So a `hooks` word can make git-lfs run the `hooks` subcommand instead, or reject the parent command's flags. The same check refuses a subcommand name as an operand or an option value for the other git-lfs commands with subcommands (`lfs ext`, `lfs logs` and `lfs migrate`).
