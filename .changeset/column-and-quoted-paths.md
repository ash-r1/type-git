---
'type-git': patch
---

Display settings no longer change what some functions return:

- `tagList()` and `branchList()` pass `--no-column`, so `column.ui`, `column.tag` or
  `column.branch` set to `always` no longer joins the names into rows (`branchList()` returned no
  branches then).
- `commit()` and the Git LFS listing pass `--no-show-signature`, so `log.showSignature` no longer
  puts signature check lines into the commit `summary` or the listed paths.

`clean()` returns the paths Git C-quotes in its messages, such as a name with a tab, a double quote
or (with `core.quotePath`) non-ASCII characters, decoded. A name that is not valid UTF-8 keeps its
quoted form, so two such names stay apart.
