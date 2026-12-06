---
'type-git': patch
---

`repo.diff()` now refuses `mergeBase: true` without a target revision unless `staged: true` is also set: a type error, and `GitArgumentError` before Git runs. Git accepts `--merge-base` only with a revision or `--cached` (`git diff --merge-base` alone prints usage and exits 129), so such a call always failed with `NonZeroExit` before. A target typed `string | undefined` is checked the same way. `repo.diff(undefined, { mergeBase: true, staged: true })` and `repo.diff('main', { mergeBase: true })` are unchanged. The new `DiffOptsWithoutTarget` type names the options accepted without a target.
