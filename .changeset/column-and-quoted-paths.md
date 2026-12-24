---
'type-git': patch
---

`tagList()` and `branchList()` pass `--no-column`, so `column.ui`, `column.tag` or `column.branch`
set to `always` no longer joins the names into rows (`branchList()` returned no branches then).
`clean()` returns the paths Git C-quotes in its messages, such as a name with a tab, a double quote
or (with `core.quotePath`) non-ASCII characters, decoded instead of quoted.
