---
'type-git': patch
---

`command(repo, 'read-tree', ...)` now checks the `--recurse-submodules` value as a Git boolean, as
Git does while it parses the options, and refuses a nonempty `--prefix` together with
`--debug-unpack`, which makes Git 2.55.0 through 2.56.1 crash and leave `index.lock` behind. The
`read-tree` audit against Git 2.56.1 classifies every refusal site of `builtin/read-tree.c`, and a
native corpus of 960 outcomes confirms the strict grammar; tree objects and the index state are
left to Git.
