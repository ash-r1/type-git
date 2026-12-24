---
"type-git": minor
---

Add four more read-only function APIs. `diffNoIndex(ctx, a, b, opts)` compares two files or directories outside any repository (`git diff --no-index`) and returns whether they differ, the files that differ (status, path below the compared directories, modes, renames with `findRenames`) and, with `patch`, the unified patch; a path Git cannot read throws although Git exits 1 there too, and line-ending conversion (`core.autocrlf`) is off. `shortlog(repo, opts)` counts commits per author or committer (`--summary`, with `email`, `numbered`, `committer`, `noMerges`, `since`, `until`, `revs` and `paths`), reading names as UTF-8. `nameRev(repo, commitish, opts)` names a commit by a ref that reaches it (`tags`, `refs`, `exclude`) and returns `undefined` when none does. `cherry(repo, upstream, opts)` lists the commits on `head` and whether the upstream already has an equivalent change.
