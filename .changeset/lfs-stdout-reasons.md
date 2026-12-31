---
'type-git': patch
---

Behavior change: when a `git lfs` command fails with nothing to say on stderr, the `GitError` message is now the reason git-lfs printed on stdout instead of `Git exited with code <n>`: `lfsPush` without `ref`, `all` or `objectId` (`At least one ref must be supplied without --all`), a push of objects missing locally (`Git LFS upload failed:` and the missing files), and `lfsInstall` refusing to overwrite another `filter.lfs` setting. Credentials in that text are hidden like the rest of the message. The 0.12 migration guide now has a section on `lfsPush` no longer adding `--all`.
