---
'type-git': patch
---

**Behavior change: some empty strings that were silently dropped now reach Git.** An empty
`shallowSince` (`fetch`, `pull`, `clone`), an empty `refspec` string (`fetch`, `pull`), an empty
`pushOption` string (`push`) and an empty `strategyOption` string (`merge`, `pull`, `rebase`,
`cherryPick`, `revert`) are now passed to Git as `git` would receive them from the command line.
Git reads an empty `--shallow-since=` as now (so it usually fails with "no commits selected for
shallow requests"), `git fetch <remote> ''` fetches only the remote's HEAD into `FETCH_HEAD`, an
empty push option is sent (a remote without push options refuses it), and `merge` and `pull` fail
on `-X ''` when they run a merge strategy (a fast-forward still succeeds); `rebase`, `cherryPick`
and `revert` accept it. These values also count in option combination checks now, in the types
and at runtime: in `fetch` and `pull` an empty `shallowSince` cannot go with `depth` and an empty
`refspec` needs `remote`, and an empty `strategyOption` is refused with a control operation
(`abort`, `continue`, `quit`, and `skip` where it exists, of `merge`, `cherryPick`, `revert` and
`rebase`) and with `rebase`'s `apply`, as Git refuses it. Leave an option out instead of passing
`''` to keep the previous behavior.

Calls that Git accepts are no longer refused:

- `merge(repo)` and `merge(repo, opts)` run `git merge` without a branch, which merges the
  current branch's upstream; `mergeEx` accepts the same calls. Options whose `abort`, `continue`
  and `quit` are all false or missing now start such a merge instead of being refused.
  With several `branch.<name>.merge` values, which Git merges together, `mergeEx` reports
  `fastForward` when HEAD moved to the tip of another ref rather than to the merge commit it
  made, not only when it moved to the first value.
- `log` passes an empty `decorateRefs` or `decorateRefsExclude` pattern to Git (which reads it as
  `refs/`), as `show` already did.
- `stashCreate` passes an empty `message`; Git then uses its default message.

`clone` with an empty `revision` or `bundleUri`, and `fetch` with an empty `remote`, are still
refused, with messages that say what Git would do instead (detach HEAD at the remote's default
branch, ignore the value, and, from Git 2.56, fetch nothing while exiting 0). `clone`, `fetch` and
`submoduleUpdate` no longer run extra Git commands to check an object filter with an empty
combined component or a raw non-ASCII byte: Git refuses such a filter itself while parsing its
options, before any transfer, so the call now fails with Git's `NonZeroExit` error instead of a
`GitArgumentError`.
