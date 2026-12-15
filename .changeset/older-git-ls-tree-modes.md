---
'type-git': patch
---

`strict(...).command('ls-tree', ...)` now recognizes the command-mode conflict wording of Git
before 2.44 (`error: --name-only is incompatible with --long`), so on those releases it refuses
conflicting `--long`/`--name-only`/`--name-status`/`--object-only` combinations before running
Git, as it already did on Git 2.44 and later, instead of leaving them to Git. The Git LFS options
`lfs.fetch({ refetch, dryRun, json })` (Git LFS 3.7.0+), `lfs.prune({ verifyUnreachable })` (Git
LFS 3.5.0+) and `lfs.lsFiles()` (Git LFS 3.2.0+) now document the Git LFS release they need.
