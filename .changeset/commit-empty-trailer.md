---
"type-git": patch
---

`command(repo, 'commit', ...)` in `type-git/strict` now refuses an empty `--trailer` value that a
later `--no-trailer` does not clear, as Git refuses it when it writes the commit (Git 2.54 and
later). `--dry-run` and the status formats, which return before the trailers are read, still
accept it.
