---
'type-git': patch
---

`repo.diff()` now refuses `mergeBase: true` without a target revision unless `staged: true` is also set: `GitArgumentError` before Git runs, and a type error when the call writes `mergeBase: true` and the target can be `undefined`. Git accepts `--merge-base` only with a revision or `--cached` (`git diff --merge-base` alone, or with only paths, prints usage and exits 129), so such a call always failed with `NonZeroExit` before. Options typed `DiffOpts` (where `mergeBase` is a `boolean`) still compile and are checked at run time. `repo.diff(undefined, { mergeBase: true, staged: true })` and `repo.diff('main', { mergeBase: true })` are unchanged. The new `DiffOptsWithoutTarget` type names the options accepted without a target.
