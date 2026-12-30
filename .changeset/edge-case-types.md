---
'type-git': patch
---

Make result types and option checks match what Git does, in cases that were loose (behavior changes):

- `DiffEntry.status` no longer lists `'B'`, which Git never prints (a rewrite shows as `M` or `T`).
- `StatusEntry.index` and `workdir` are the new `StatusCode` union (`'.'`, `'M'`, `'T'`, `'A'`, `'D'`, `'R'`, `'C'`, `'U'`, `'?'`, `'!'`) instead of `string`.
- The types of `StatusPorcelain.branch`, `BranchInfo.gone` and `RemoteInfo.pushUrls` are no longer optional (the values were already always set; `gone` is `false` for a branch without an upstream).
- `status()` no longer takes `porcelain` or `nullTerminated`, which changed nothing; an untyped caller that passes them gets a `GitArgumentError`.
- `commitEx()` returns `branch: null` on a detached HEAD, as `branchCurrent()` does, instead of `'HEAD'`.
- `tagShow()` returns the signature of a signed tag in the new `signature` field, and `message` no longer ends with it.

Renames that keep the old names working:

- `lfsPreUploadEx()` and `lfsPreDownloadEx()` are the new names of `lfsPreUpload()` and `lfsPreDownload()` in `type-git/lfs`, since they run more than one command like the other `Ex` functions. The old names stay as deprecated aliases of the same functions; their error messages now name the `Ex` functions.
- `tagShow()` returns `object` (the object the tag points to), `objectType` (its type) and `peeled` (the first object that is not a tag; absent for a tag of a tag on Git before 2.44, which peels only once). `commit`, which held the same value as `object` though it need not be a commit, is deprecated.

Option pairs that Git accepts but ignores part of are now passed to Git instead of refused (behavior change; the option docs say when Git ignores them): `clone` `noTags` with `mirror`; `lsFiles` `exclude`/`excludeFrom`/`excludeStandard` without `others`/`ignored`/`killed`, `directory` without `others`/`killed`, `noEmptyDirectory` without `directory`, `errorUnmatch` without `paths`, and `deduplicate` with `tags`/`stage`/`unmerged`; `log` `decorateRefs`/`decorateRefsExclude` without `decorate`; `worktreeAdd` `guessRemote` with `branch`/`forceBranch`; `grep` `onlyMatching` with `invertMatch`; `describe` `contains` with `abbrev`, `candidates`, `exactMatch`, `firstParent`, `tags`, `dirty` or `broken` (any mark value, since Git never prints it there), and with `all` and `match`/`exclude` (Git before 2.55 ignores those). Still refused: `describe` `contains` with `long` (the name-rev name has no parts to read apart), an `init` `initialBranch` Git refuses, and a `submoduleUpdate` `depth` below 1 (refused by some Git versions).
