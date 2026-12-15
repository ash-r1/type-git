---
"type-git": patch
---

`log()` can now return decorations and the source ref of each commit. `decorate: true` fills `Commit.decorations` with the refs that point at each commit, parsed from `git log --decorate=full` into `head` (with the attached branch as `target`, or none while detached), `ref` (full ref names such as `refs/heads/main` and `refs/tags/v1`), `grafted` and `replaced` entries. `decorateRefs` and `decorateRefsExclude` take one pattern or a list, require `decorate: true` and refuse empty patterns (Git reads them as `refs`, which matches every ref but HEAD). `source: true` fills `Commit.source` with the ref that reached the commit (`%S`). These options were refused at runtime before; `decorate` is now a boolean instead of the unused `'short' | 'full' | 'auto' | 'no'` union, because type-git always asks Git for full ref names.
