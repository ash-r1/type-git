---
"type-git": patch
---

`remoteList()` now lists a remote that has no `url`, with empty URLs, as `git remote -v` does, and
leaves `fetchUrl` empty for a remote that has only a `pushurl` instead of reporting the push URL as
its fetch URL. The descriptions of the returned fields now say what Git returns in the other
states:

- `commitEx()` returns `'HEAD'` as the branch on a detached HEAD.
- `status()` returns `'(detached)'` as the branch on a detached HEAD, and leaves out
  `ahead`/`behind` when the upstream is gone, or with `aheadBehind: false` when the branch
  differs from its upstream.
- A stash entry made on a detached HEAD has the branch `'(no branch)'`.
- `tagShow()` returns the object the tag points to without peeling it.
- `branchList()` returns abbreviated commit names.

`diff()` with `nameStatus` (and `diffEx()`) now returns the score Git prints for a rewritten file
(`M100`, `T100` with `detectRewrites`) as `dissimilarity`, and `status()` sets
`aheadBehindUnknown: true` when, with `aheadBehind: false`, Git prints `# branch.ab +? -?`
because the branch differs from its upstream.
