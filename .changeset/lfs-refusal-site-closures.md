---
"type-git": patch
---

Let Git LFS audit scopes reach `complete` on the same criterion as Git's: the refusal sites of the `commands` package in the pinned git-lfs 3.8.0 source (the calls that end a command or report a fatal or logged error, such as `Exit`, `ExitWithError`, `ExitWithCode`, `LoggedError`, `Panic` and `os.Exit`, and the cobra argument validators) are extracted into a snapshot that CI compares with every LFS closure. Package methods that reach a refusal count as references through any selector, so a closure cannot leave them out silently. Audit tooling only; no runtime or type change.
