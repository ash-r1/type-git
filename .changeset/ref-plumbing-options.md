---
"type-git": patch
---

Add the remaining ref plumbing operations to `type-git/plumbing`. `symbolicRef` accepts `short` (`--short`) and `recurse` (`false` sends `--no-recurse`, Git 2.39+) when reading, and `reason` (`-m`, an empty reason is refused as Git refuses it) when setting. The new `symbolicRefDelete` deletes a symbolic ref (`--delete`). The new `showRef` lists refs as `{ name, hash, peeled? }`, with `branches`, `tags`, `head`, `dereference` and `patterns`, and returns an empty array when nothing matches.
