---
"type-git": patch
---

Add `pathspecFileNul` to `add`, `commit`, `reset`, `restore`, `rm`, `stash.push` and path `checkout`, so `pathspecFromFile` can list NUL-separated, literal pathspecs (`--pathspec-file-nul`). It is refused before Git runs unless `pathspecFromFile` is a nonempty string, as Git requires. Add `force` to `branch.rename` (`git branch -M`) to replace an existing branch.
