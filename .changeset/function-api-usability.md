---
'type-git': patch
---

Usability fixes for the function API.

- `merge(repo, { abort: true })`, `merge(repo, { continue: true })` and `merge(repo, { quit: true })` conclude a merge in progress without a branch argument. The form with a branch keeps working.
- `log(repo, { paths: [...] })` shows only the commits that change those paths.
- `status()` refuses an `untracked` or `ignored` value other than the documented ones with a `GitArgumentError`; it used to ignore it.
- When Git reports a failure only on standard output, as `stashPop` and `stashApply` do for a conflict, the `GitError` message is the `CONFLICT (...)` line instead of `Git exited with code 1`.
- The strict API explains a string passed where an option tuple or an operand object is expected (`['--max-count', '5']`, `{ operand: 'main' }`) instead of reporting `Expected a string operand without NUL`.
- `GitError.pushRejections()` lists the refs a failed `push` reports as rejected, with Git's reason (`non-fast-forward`, `fetch first`, `stale info`, `pre-receive hook declined`, ...), and `isPushRejected()` says whether there is one. `category` is unchanged.
- `pull(repo, { remote, refspec })` takes refspecs as `fetch` and `push` do. `branch` keeps working and cannot be combined with `refspec`.
- The paths of `MergeResult.conflicts` and `StatusEntry` are documented as relative to the top of the working tree, with `:(top,literal)` to pass them to `add()` from a handle opened in a subdirectory.
