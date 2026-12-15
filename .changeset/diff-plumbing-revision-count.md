---
"type-git": patch
---

strict: refuse diff-index and diff-files revision counts that Git refuses in any repository

- diff-index needs exactly one tree-ish after `setup_revisions`. It now refuses a command with
  no word before `--` and no ref-listing option, `--stdin` or `--default` (`git diff-index
  --cached`, `git diff-index -- f`). It also refuses two revisions before `--`
  (`git diff-index HEAD HEAD~1 -- f`) and `--merge`, which always adds two or more.
- diff-files takes no revision. It now refuses a word before `--` (`git diff-files HEAD -- f`),
  `--merge`, and `--default` when nothing else marks revision input as seen (no word, no
  `--stdin`, and no `--all`, `--branches`, `--tags`, `--remotes`, `--glob` or `--bisect`).
- With `--walk-reflogs` (`-g`), a revision goes to the reflog walk instead, so those counts are
  left to Git. `<rev>^@` adds no revision for a root commit, and `--ignore-missing` drops a missing
  revision, so words like these are not counted. Words without `--` can be paths, so they are
  left to Git.
- New rule predicate `countWithoutSuffix`: true when an array holds at least `atLeast` words
  that do not end with `suffix`.
