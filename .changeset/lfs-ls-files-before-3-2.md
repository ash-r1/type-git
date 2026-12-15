---
'type-git': patch
---

`repo.lfs.lsFiles()` and `repo.lfsExtra.preDownload({ ref })` now work with Git LFS releases before 3.2. Those releases reject `git lfs ls-files --json` as an unknown flag. When that happens, type-git reads the same fields (path, object ID, exact size, checkout and download state) from `git lfs ls-files --debug` instead. Any other failure is reported as before.

Results were checked against git-lfs 2.13.3, 3.0.2, 3.1.4 and 3.8.0. All four return identical entries, including paths that contain spaces, line feeds or non-ASCII characters.
