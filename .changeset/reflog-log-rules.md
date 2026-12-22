---
'type-git': patch
---

`command(repo, 'reflog show', …)` and `command(repo, 'reflog', …)` without a subcommand now check
the same argument rules as `git log`, which Git runs for them with the reflog walk in effect.
`--follow` without exactly one path, `--quiet` or `-q` with `--name-only`, `--name-status` or
`--check`, `--find-object` with `--pickaxe-regex` or `-i`, an empty revision word, a bare `^`, an
option after `..`, an empty path and a negative final `--max-count-oldest` (which crashes the
reflog walk) are refused before Git runs. As for `git log`, a `--` operand after
`--end-of-options` is refused in favor of the `['--']` separator token. `-L`, `--no-patch`, `-s`,
`--quiet`, `--no-quiet` and `--ignore-missing` now carry the same effects as for `git log`. Both
scopes are now audited against Git 2.56.1.

With a reflog walk (`reflog show`, `reflog`, or `-g`/`--walk-reflogs`), `--merge` is now refused
for these scopes and for `log`, `show`, `whatchanged` and `rev-list`, and `-L` with `--parents` for
all but `rev-list`: both always limit the walk, which Git cannot combine with the reflog walk.
