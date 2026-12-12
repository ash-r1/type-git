---
"type-git": patch
---

Let Git LFS audit scopes reach `complete` on the same criterion as Git's: the refusal sites of the `commands` package in the pinned git-lfs 3.8.0 source (`Exit`, `ExitWithError`, `ExitWithCode`, `FullError`, `LoggedError`, `Panic`, `os.Exit` and the cobra argument validators) are extracted into a snapshot that CI compares with every LFS closure. Audit tooling only; no runtime or type change.
