---
"type-git": patch
---

Check `submodule` and its 11 subcommands against Git 2.55.0 and close their audits. The strict
`command()` API now refuses what Git refuses before it touches a submodule:

- an empty path for `submodule init`, `deinit`, `update`, `status`, `sync` and `absorbgitdirs`,
  and for `submodule summary` unless its summary limit is 0;
- for `submodule add`: an empty repository, or one that is not a relative URL (`./` or `../`),
  an absolute path or a URL with a colon; a repository with no guessable name and no path; a
  `--name` that is empty or has a `..` component; and, with a relative repository URL (which
  Git accepts only from the top level of the work tree), a path that normalizes to nothing
  (`.`, `a/..`) or leaves the work tree (`../x`), or a normalized path (or without one the
  guessed name) that starts with `-` without `--force`;
- for `submodule update`: a negative `--jobs`, and `--jobs=0`, which makes Git abort with an
  internal error.

With a relative repository URL, a `submodule add` path starting with `-` without `--force` is
refused even where Git's internal `git add --dry-run` happens to read it as one of its own
options (such as `-v`), a type-git restriction.

A path, given or guessed, passes only if one platform's reading passes every check that applies
(the path itself, the submodule name without `--name`, and the leading `-` without `--force`):
a repository such as `./a\..\.` guesses `a\..\.` with `/` separators (a usable path but not a
valid name) and `.` with `\` separators (a valid name but not a usable path), and a path such
as `./a\..\-x` reads as `a\..\-x` (not a valid name) or `-x` (a leading `-`), so both are
refused.
