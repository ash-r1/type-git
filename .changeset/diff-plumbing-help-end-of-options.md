---
"type-git": patch
---

strict: check diff-tree, diff-index and diff-files before a later `-h`, and accept their `--end-of-options`

- These commands run `setup_revisions` (with `diff_setup_done`) before they look at a leftover
  `-h`, so the diff and revision option conflicts are now checked even when `-h` is present
  (`git diff-index --name-only --name-status -h`, `git diff-tree --graph --reverse HEAD -h`). A
  scope can list the option groups whose rules Git checks before help (`beforeHelpGroups`).
- diff-index and diff-files now refuse the revision words diff-tree already refused: an empty
  revision or pathspec, a lone `^`, a malformed `^`-prefixed revision, a word read before
  `--ignore-missing`, and a detached `--` as the value of `-O`, `--default`, `-S`, `-G` or `-I`. These checks run
  before a later `-h` too.
- `--end-of-options` is now accepted by diff-tree, diff-index and diff-files. As in
  `setup_revisions`, no option may follow it, the first `--` after it is still the separator,
  and a raw `--` operand before it is refused because Git would take it as the separator. Other
  words that start with `-` are left to Git, since they can name refs (`refs/heads/-x`).
- blame keeps refusing `--end-of-options`, now with a reason: Git's blame stops its option pass
  there but passes the next word to `setup_revisions`, which reads it as an option
  (`git blame --end-of-options --output=<file> <path>` writes the file), and a later `--help-all`
  is not a help request there. It is refused where it is reached; help given before it still
  exits. Use `["--"]` instead.
