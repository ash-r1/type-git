---
'type-git': patch
---

`submoduleUpdate`, `submoduleAdd` and `restore` call the progress callbacks they dropped. Git
reports the progress of cloning and fetching submodules, and that of files a filter such as Git
LFS delays while `restore` writes them ("Filtering content"), to a pipe only with `--progress`;
with `onProgress` (and for `restore` also `onLfsProgress`) they now pass it, as `clone`, `fetch`,
`pull` and `push` do. `restore` keeps `progress: false` when it is given, and its `progress`
option now says which progress Git reports: none for files no filter delays.
