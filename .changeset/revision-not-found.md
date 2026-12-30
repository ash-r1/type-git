---
"type-git": patch
---

Add `GitError.isRevisionNotFound()`. It is `true` when the command named a revision, object, branch, remote ref or stash entry that does not exist: an unknown name or commit ID given to `log`, `diff`, `show`, `switch`, `merge`, `rebase`, `reset`, `restore` or `branchCreate`, `@{<n>}` past the end of a reflog, a branch to delete, rename or track that does not exist, a ref that `fetch` cannot find on the remote, and a source or remote branch that `push` cannot find. It reads Git's own English lines of `stderr` (Git 2.25 to 2.98) and leaves `category` unchanged. It is `false` for a path that a revision does not contain, a pathspec that matches no file, a remote that does not exist, a branch without an upstream, and an object that Git reports as damaged or that a ref names but that is gone.
