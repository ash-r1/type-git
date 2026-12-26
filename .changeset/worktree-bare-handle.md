---
"type-git": patch
---

The `worktree` functions (`worktreeAdd`, `worktreeList`, `worktreeLock`, `worktreeUnlock`, `worktreeMove`, `worktreeRemove`, `worktreePrune`, `worktreeRepair`) accept a bare repository handle in their types, as `git worktree` does and as they already did at run time. `worktreeList()` leaves out the entry Git prints for the bare repository itself, which has no HEAD; its documentation now says so.
