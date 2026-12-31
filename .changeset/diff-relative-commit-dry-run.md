---
'type-git': patch
---

`diff()` and `diffEx()` take `relative` (`--relative[=<path>]`): `true` leaves out changes outside the handle's directory and gives paths relative to it, and a string names the directory from the top of the working tree (Git matches it as a plain prefix, so end it with `/`). Without it the paths stay from the top, whatever `diff.relative` says.

New `commitDryRun()` runs `git commit --dry-run --porcelain -z` with the options of `commit()` that choose what would be committed (`all`, `amend`, `paths`, `include`, `only`, `pathspecFromFile`, `untrackedFiles`) and resolves with `committable` (exit 0, or exit 1 for nothing to commit) and the listed entries, in the codes of `status()`. An exit 1 that follows an `error:` line, such as a path that matches nothing, throws.

`commitDryRun()` keeps Git's messages untranslated, so an error such as a path that matches no file throws also with `localizedMessages: true`.

`CommitDryRunOpts` writes out the path states of `include`, `only`, `all`, `paths`, `pathspecFromFile` and `pathspecFileNul` as the same union as `CommitOpts`, so completion inside its option object stays fast.
