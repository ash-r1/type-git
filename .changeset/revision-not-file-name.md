---
'type-git': patch
---

**`checkout()` (`type-git/legacy`) no longer throws away local changes to a file whose name was passed as the branch.** Calling `checkout(repo, 'x')` to switch to a branch `x` used to restore the file `x` from the index instead, silently discarding its uncommitted changes, when no branch, tag or commit was named `x` (also with `guess: false` when only a remote-tracking branch had that name). The call now fails with Git's "invalid reference" error and leaves the file untouched.

A revision argument is now always read as a revision, even when a file or directory of the same name exists in the work tree. `log()` with `ref` and no `paths`, `diff()` with a target and no `paths`, `show()`, `revListCount()` (`type-git/plumbing`, also without a ref, for `HEAD`) and `checkout()` with a branch or commit (`type-git/legacy`) now end the revisions with `--`, and `revParse(repo, ref)` passes `--revs-only <ref> --`. Calls whose result changes:

- A name that only a tracked file or a directory has (no branch, tag or commit): `log()` listed the commits that changed it, `diff()` diffed it, `show()` showed `HEAD` limited to it, `revParse()` returned the name itself, and `checkout()` restored the file from the index, dropping its local changes. They now fail with Git's "bad revision" (`checkout()`: "invalid reference") error. For an untracked file, `log()`, `diff()` and `show()` returned empty output and `checkout()` failed with "pathspec did not match". `revListCount()` failed with Git's usage text and now fails with "bad revision".
- A name that is both a branch (or tag) and a file: `log()`, `diff()`, `show()` and `revListCount()` failed with "ambiguous argument … both revision and filename" and now use the revision. `revListCount()` without a ref did the same when a file is named `HEAD`.
- A name that is neither: the error is now "bad revision" instead of "ambiguous argument … unknown revision or path not in the working tree", and for `checkout()` "invalid reference" instead of "pathspec did not match".
- `checkout()` with `startPoint` that is not a commit: the error is now "invalid reference" instead of "is not a commit and a branch cannot be created from it".
- `checkout()` with a name that only a remote-tracking branch has and that is also a file: Git refused it as ambiguous and now switches to a new local tracking branch, as it does when no such file exists. With `guess: false` (or `checkout.guess=false`), `checkout()` restored the file from the index, dropping its local changes (or failed with "pathspec did not match" for an untracked file), and now fails with "invalid reference".
- `GitError.context.exitCode` of these refusals is now 128: `checkout()` exited 1 for "pathspec did not match", and `revListCount()` 129 for its usage text.
