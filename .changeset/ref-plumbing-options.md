---
"type-git": patch
---

Add the remaining ref plumbing operations to `type-git/plumbing`. `symbolicRef` accepts `short` (`--short`) and `recurse` (`false` sends `--no-recurse`, Git 2.39+) when reading, and `reason` (`-m`, an empty reason is refused as Git refuses it) when setting. The new `symbolicRefDelete` deletes a symbolic ref (`--delete`). The new `showRef` lists refs as `{ name, hash, peeled? }`, with `branches`, `tags`, `head`, `dereference` and `patterns`, and returns an empty array when nothing matches. When setting, `symbolicRef` now refuses a name that Git 2.56 refuses to write (anything but a `HEAD`-like name of capitals and `_`, or a name below `refs/` without empty, `.` or `..` components), because older Git writes such names as files, even outside the repository. `showRef` and the merge-base list modes throw when Git reports an error on stderr, also when older Git still exits 0.
