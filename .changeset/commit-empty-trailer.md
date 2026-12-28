---
"type-git": patch
---

`command()` in `type-git/strict` refuses more argument lists that Git 2.56.1 refuses:

- `commit` and `tag` refuse a `--trailer` value that is empty or starts with `=`, unless a later
  `--no-trailer` clears it, as Git refuses it when it writes the commit or the tag object (Git
  2.54 and later). For `commit`, `--dry-run` and the status formats, which return before the
  trailers are read, still accept it.
- The revision commands (`log`, `show`, `rev-list` and the others) refuse `--reflog` with
  `--graph` while `--no-walk` holds (as in `show`) and no `--not` appears anywhere.
- They also refuse, at run time only, a `--exclude-hidden` given again before `--all` or `--glob`
  consumes it, or followed by `--branches`, `--tags` or `--remotes`. Git refuses these only when it
  reads at least one configuration entry, which every repository `git init` or `git clone` made
  has; in a repository without any (no repository, global or system entry at all) Git accepts
  them, and `command()` still refuses them.
- `pull` refuses a final `--no-ipv4` or `--no-ipv6`, which it passes to fetch, where Git 2.42 and
  later have no negative form, and a `--signoff` with a value, which it passes to merge or rebase,
  whose `--signoff` takes none (unless `--dry-run` stops pull after fetch).
