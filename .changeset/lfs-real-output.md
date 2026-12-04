---
"type-git": patch
---

Fix Git LFS results that only mocked output had covered, found by new tests against a real `git-lfs`:

- `onLfsProgress` now fires for `repo.lfs.pull()`, `fetch()`, `push()`, `checkout()` and `lfsExtra.preUpload()`. These `git lfs` commands print their progress meter to stdout, which was never read, and `checkout()` did not pass the callback on.
- LFS progress sizes and rates use decimal units as Git LFS prints them (`1.5 MB` is 1,500,000 bytes, not 1,572,864), up to `PB` and `PB/s`.
- `lfsExtra.preUpload()` now reports `uploadedBytes` (it was always 0), taken from the Git LFS progress meter.
- `repo.lfs.trackList()` now returns the tracked patterns (it always returned an empty list) and reads `[lockable]` patterns, patterns from directories whose names contain spaces, and translated headers.
