---
"type-git": patch
---

Fix Git LFS results that only mocked output had covered, found by new tests against a real `git-lfs`:

- `onLfsProgress` now fires for `repo.lfs.pull()`, `fetch()`, `push()`, `checkout()` and `lfsExtra.preUpload()`. These `git lfs` commands print their progress meter to stdout, which was never read, and `checkout()` did not pass the callback on.
- LFS progress sizes and rates use decimal units as Git LFS prints them (`1.5 MB` is 1,500,000 bytes, not 1,572,864), up to `PB` and `PB/s`.
- `LfsProgress.bytesTotal` is no longer estimated from `percent`, which Git LFS computes from finished files, not bytes (1 MB done of a 1 MB + 999 MB transfer gave a 2 MB total). Git LFS does not print the total, so `bytesTotal` is 0 until every file has finished and then equals `bytesSoFar`.
- `lfsExtra.preUpload()` now reports `uploadedBytes` (it was always 0), taken from the Git LFS progress meter.
- `repo.lfs.trackList()` now returns the tracked patterns (it always returned an empty list). It reads `git lfs track --json` (Git LFS 3.2+), which keeps a pattern and its lockable flag apart, and falls back to the text listing on older Git LFS, where it handles `[lockable]` patterns, directories whose names contain spaces or parentheses, and translated headers.
