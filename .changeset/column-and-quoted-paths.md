---
'type-git': patch
---

Display settings no longer change what some functions return:

- `tagList()` and `branchList()` pass `--no-column`, so `column.ui`, `column.tag` or
  `column.branch` set to `always` no longer joins the names into rows (`branchList()` returned no
  branches then).
- `commitEx()` (in the `git log` it runs after the commit) and the Git LFS listing pass
  `--no-show-signature`, so `log.showSignature` no longer puts signature check lines into the
  commit `summary` or the listed paths. `commit()` returns Git's output as `{ raw }` and runs no
  `git log`.
- The listing that checks paths for Git LFS before 3.2 also passes `--root` and
  `log.diffMerges=separate`, so `log.showRoot=false` or `log.diffMerges=off` no longer leaves out
  the paths of the root commit or of a merge.

`clean()` returns the paths Git C-quotes in its messages, such as a name with a tab, a double quote
or non-ASCII characters, decoded, whatever `core.quotePath` says. A name that is not valid UTF-8
is returned as Git's C-quoted text (starting with `"`), so two such names stay apart; a valid name
that is literally that quoted text cannot be told apart from it. Decoding a C-quoted path (also in
`status()`) keeps a leading U+FEFF in the name.
