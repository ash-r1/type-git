---
'type-git': patch
---

Document that `repo.lfsExtra.preDownload()` lists and fetches nothing when LFS is disabled for the repository (`lfs: 'disabled'`): every count in the result is 0, even with `oids`, so `downloadedCount + skippedCount` is not the number of requested objects in that mode. The arguments are still checked first. Behavior is unchanged.
