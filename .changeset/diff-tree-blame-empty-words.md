---
"type-git": patch
---

strict: check diff-tree and blame empty words against Git 2.55.0

- `diff-tree` reads `-h` only after `setup_revisions`, so an empty revision, a lone `^`, a malformed
  `^`-prefixed revision or an empty pathspec is now refused even when `-h` follows or precedes it
  (`git diff-tree '' -h`, `git diff-tree -h ''`). A `-h` on its own, or after valid words, is still a
  help request. Rules can now mark themselves as checked before the help word (`beforeHelp`), at runtime
  and at the type level.
- `diff-tree` without `--stdin` needs a tree: `git diff-tree`, `git diff-tree -p` and
  `git diff-tree -r -- f` are refused (Git prints its usage and exits 129). The ref-listing options
  (`--all`, `--branches`, `--tags`, `--remotes`, `--glob`, `--reflog`, `--alternate-refs`,
  `--indexed-objects`, `--bisect`, `--merge`, `--default`) can supply a tree, so they are left to Git.
- `blame --ignore-missing` skips an empty revision wherever the option appears, so
  `git blame --ignore-missing '' f` is no longer refused. An empty path stays refused: the last word
  without `--`, the first word after `--` when nothing precedes it, or the word after `--` after
  revisions. A new `operandLast` state key holds the last operand.
- `stash list ''` stays accepted: `git stash list` reads its words only when a stash exists, and
  returns before that otherwise.

Left to Git: `blame --ignore-missing '' <rev>` (the empty word is the path only when the final word
names a revision), and `diff-tree --ignore-missing ''` or `diff-tree <path>`, which leave no tree.
