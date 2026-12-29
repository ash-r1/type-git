---
'type-git': patch
---

`submoduleUpdate`, `submoduleAdd` and `restore` call `onProgress`. They dropped it, and Git reports
the progress of cloning and fetching submodules, and of updating files, only to a terminal; with
`onProgress` they now pass `--progress`, as `clone`, `fetch`, `pull` and `push` do. `restore`
keeps `progress: false` when it is given.
