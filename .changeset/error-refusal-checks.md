---
"type-git": patch
---

Add three checks to `GitError`, in the form of `isLockConflict()`, for refusals that keep
`category` `unknown`:

- `isUnresolvedConflict()`: Git refused because unmerged paths from an earlier conflict remain
  (`error: Committing is not possible because you have unmerged files.`, the same for merging,
  pulling, cherry-picking, reverting and rebasing, `fatal: Exiting because of an unresolved
  conflict.`, and checkout's `error: you need to resolve your current index first`).
- `wouldOverwriteLocalChanges()`: the command would overwrite or remove local changes or
  untracked files (`error: Your local changes to the following files would be overwritten by
  ...:`, `The following untracked working tree files would be overwritten by ...:` and the
  per-entry and sequencer forms, also when the path in a per-entry form holds a line feed).
- `isNotRepository()`: Git found no repository (`fatal: not a git repository ...`), as for
  `openRepo()` on a directory outside any repository.

They read Git's own English lines of `stderr` (checked with Git 2.30, 2.33, 2.34, 2.37, 2.38, 2.41, 2.42, 2.56.1 and 2.98.0), so
they are `false` for messages Git translated with `localizedMessages: true`. `rebase`, `pull
--rebase` and `stash`, which refuse with `<path>: needs merge` or `cannot rebase: You have
unstaged changes.`, and `openRepo()` on a path that does not exist are not recognized. `category`
is unchanged.
