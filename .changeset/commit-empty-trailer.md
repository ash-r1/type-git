---
"type-git": patch
---

`command(repo, 'commit', ...)` in `type-git/strict` now refuses a `--trailer` value that is empty
or starts with `=`, unless a later `--no-trailer` clears it, as Git refuses it when it writes the
commit (Git 2.54 and later). `--dry-run` and the status formats, which return before the trailers
are read, still accept it.
