---
"type-git": patch
---

`openRepo(..., { untrusted: true })` also checks the `config.worktree` file of every worktree and
the Git directories below `modules` (submodules, checked out or not, also those of linked
worktrees, with a limit on how many directories the walk lists), refuses a linked worktree whose
`commondir` names another repository and a submodule path that is not valid UTF-8, and lists submodules the same way when `GIT_LITERAL_PATHSPECS` is set. A file directly below `.git/worktrees` is skipped as Git skips it.
