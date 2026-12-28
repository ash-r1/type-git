---
"type-git": patch
---

`command()` in `type-git/strict` refuses more argument lists that Git always refuses:

- `commit` and `tag` refuse a `--trailer` value that is empty or starts with `=`, unless a later
  `--no-trailer` clears it, as Git refuses it when it writes the commit or the tag object (Git
  2.54 and later). For `commit`, `--dry-run` and the status formats, which return before the
  trailers are read, still accept it.
- The revision commands (`log`, `show`, `rev-list` and the others) refuse `--reflog` with
  `--graph` while `--no-walk` holds (as in `show`) and no `--not` precedes it.
- They also refuse, at run time only, a `--exclude-hidden` given again before `--all` or `--glob`
  consumes it, or followed by `--branches`, `--tags` or `--remotes`.
