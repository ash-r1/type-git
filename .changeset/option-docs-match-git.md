---
'type-git': patch
---

Corrected option descriptions that said something other than what the call does. `push()` `prune` deletes branches on the remote, not only remote-tracking refs. `rebase()` `noFf` replays every commit (Git's `--no-ff`, a synonym of `--force-rebase`) and does not create a merge commit. `clone()` `shared` borrows objects from the source repository, not from a reference repository. `status()` `porcelain` and `nullTerminated` are ignored. The descriptions of `push()` `forceWithLease: true`, `fetch()` `setUpstream`, `rebase()` `keepBase`, `reset()` `intentToAdd` and `branchCreate()` `recurseSubmodules` now say what Git does with them.
