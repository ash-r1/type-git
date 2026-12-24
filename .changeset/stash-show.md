---
"type-git": patch
---

Add the remaining `git stash` subcommands as functions.

- `stashShow(repo, opts)` lists the files a stash entry changes, each with its status, paths (old path and similarity for a rename), modes, blobs and added/deleted line counts (`binary` for a binary file). Options: `index`, `includeUntracked`, `onlyUntracked` (Git 2.32+) and `findRenames`. `stash.showIncludeUntracked`, `diff.relative`, `diff.renames`, `diff.ignoreSubmodules` and `submodule.<name>.ignore` do not change the listed files.
- `stashCreate(repo, opts)` makes a stash commit without storing it or touching the working tree and returns its object name, or `undefined` when Git prints nothing and exits 0. Any other exit throws `GitError` with Git's exit code; a silent exit 1 means only file timestamps changed or, before Git 2.56, that the index could not be locked.
- `stashStore(repo, commit, opts)` stores such a commit as the newest entry, with an optional `message`.
- `stashBranch(repo, branch, opts)` creates and checks out a branch at the commit an entry was made on, applies the entry and drops it, with the handle's LFS mode.
