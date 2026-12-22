---
"type-git": patch
---

Add the remaining worktree and init options. `worktreeAdd` takes `forceBranch` (`-B`, create or reset the branch; refused with `branch` or `detach`), `lockReason` (`--reason`, Git 2.33+, requires `lock: true`), `guessRemote` (`--[no-]guess-remote`) and `relativePaths` (`--[no-]relative-paths`, Git 2.48+); `worktreeMove` and `worktreeRepair` take `relativePaths`; and `init` takes `refFormat` (`--ref-format`, `files` or `reftable`, Git 2.45+).
