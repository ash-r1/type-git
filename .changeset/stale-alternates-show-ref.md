---
'type-git': patch
---

`showRef()` no longer throws in a repository whose alternates entry points at a directory that is
gone (as left by a `--reference` clone whose reference was removed). Git lists the refs and only
warns about the entry; the warning is now ignored, as `mergeBase()` already did.
