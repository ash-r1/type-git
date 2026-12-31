---
'type-git': patch
---

`submoduleUpdate()` takes `paths`, which limits the update to the submodules at those paths
(`git submodule update [--init] -- <path>...`); a string is refused, as it would be spread into
one path per character. A refused `cherryPick()` or `revert()` now uses Git's `error:` line as the
message (for example "commit … is a merge but no -m option was given.") instead of the closing
"cherry-pick failed" / "revert failed" line. `lfsPull()` and `lfsCheckout()` document that
git-lfs leaves the pointer files and exits 0 when Git LFS is not installed for the repository,
and `configUnset()` that Git exits with code 5, printing nothing, for a key that is not set.
