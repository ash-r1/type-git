---
'type-git': patch
---

Add typed worktree APIs for Git commands that answer through their exit code. Each one returns the answer for the "yes" and "no" exit codes and still throws `GitError` for any other exit (such as 128 for an unknown revision), a cancelled call, or a native signal:

- `repo.isAncestor(ancestor, descendant)` runs `git merge-base --is-ancestor` and returns `true` on exit 0, `false` on exit 1.
- `repo.refExists(ref)` runs `git show-ref --verify --quiet` and returns `false` on exit 1. `ref` is a full ref name or `HEAD`; short names are not expanded.
- `repo.checkIgnore(paths, { noIndex? })` runs `git check-ignore -v -z --stdin`, sending the paths on standard input, and returns the ignored paths in input order, or `[]` on exit 1. A path that a negated pattern re-includes is left out, also on Git 2.25, which reports it without `-v`. A leading `:` in a path is matched literally, not as pathspec magic.
- `repo.hasDiff(target?, { staged?, ignoreWhitespace?, paths? })` runs `git diff --quiet --no-ext-diff --no-textconv --no-renames` and returns `true` on exit 1, `false` on exit 0. `target` is always read as a revision (`--` follows it), never as a path. A renamed file counts as a difference, also with `ignoreWhitespace`.

Revisions and refs that are empty or start with `-` (other than a lone `-`), and `checkIgnore`/`hasDiff` paths that are not an array of strings or contain a NUL character, are refused with `GitArgumentError` before Git runs. New option types: `CheckIgnoreOpts`, `HasDiffOpts`.
