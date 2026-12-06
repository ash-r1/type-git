---
'type-git': patch
---

Fix `repo.lfsExtra.preDownload()`, which never downloaded anything: it passed object IDs to `git lfs fetch`, which takes refs and rejects an object ID with `Invalid ref argument`, so every object was reported in `skippedCount`. It now lists the ref's objects with `git lfs ls-files --json <ref>` and runs `git lfs fetch <remote> <ref>`; with `oids` only those objects are fetched, through `--include` patterns anchored at their paths in `ref`. The listing is read again afterwards, so `downloadedCount` and `downloadedBytes` count the objects that are now stored locally (`downloadedBytes` is their exact size, no longer the rounded progress-meter figure), and `skippedCount` counts the requested objects that were already local or are not in `ref`. Objects that are already local are not fetched again.

`oids` now needs `ref` (a type error, and `GitArgumentError` at run time), because Git LFS cannot fetch an object by ID alone; an empty `oids` list downloads nothing; a `ref` that `git lfs ls-files` cannot read, and a failed `git lfs fetch` (unknown remote, unreachable LFS server), throw `GitError` instead of returning zero counts or counting the objects as skipped; and the arguments are checked before the LFS mode, so `{ oids }` without `ref` throws even with `lfs: 'disabled'`. `batchSize` now sets the number of objects per `git lfs fetch --include` call. Git LFS has no escape for a comma in `--include`, so a requested object whose only path contains a comma is matched with `?` in that position and another object whose path differs only there is fetched too.

`git.lfs.version()` now returns the version number (`"3.4.1"`), as `repo.lfs.version()` does, instead of the whole `git lfs version` line (`"git-lfs/3.4.1 (GitHub; linux amd64; go 1.22.2)"`).
