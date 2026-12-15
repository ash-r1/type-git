---
'type-git': patch
---

`strict(...).command('ls-tree', ...)` now recognizes the command-mode conflict wording of Git
2.36 to 2.43 (``error: option `name-only' is incompatible with --long`` on 2.36 to 2.42,
`error: --name-only is incompatible with --long` on 2.43), so on those releases it refuses
conflicting `--long`/`--name-only`/`--name-status`/`--object-only` combinations before running
Git, as it already did on Git 2.44 and later, instead of leaving them to Git. The Git LFS options
`lfs.fetch({ refetch, dryRun, json })` (Git LFS 3.7.0+) and `lfs.prune({ verifyUnreachable })` (Git
LFS 3.5.0+) now document the Git LFS release they need.
