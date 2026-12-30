---
'type-git': patch
---

Add `branchCopy(repo, oldName, newName, { force })` (`git branch -c|-C`) and
`branchUnsetUpstream(repo, branch)` (`git branch --unset-upstream`). `branchCopy` copies the branch
with its configuration and reflog and leaves HEAD where it is; with `force` it replaces an existing
branch, except the one checked out in this worktree (current Git also refuses one checked out in
another worktree; Git 2.25 replaces it). `branchUnsetUpstream` refuses an empty name, which Git
would read as the current branch; Git fails for a branch without an upstream.

The documentation of `branchRename`'s `force` now says the same: Git 2.25 replaces a branch
checked out in another worktree with `-M`, and in a bare repository `-M` replaces the branch HEAD
points to.
