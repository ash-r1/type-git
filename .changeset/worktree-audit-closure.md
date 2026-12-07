---
'type-git': patch
---

Align the `worktree` subcommands with Git 2.55.0 and close their audit scopes.

- `repo.worktree.add()` and strict `worktree add` refuse a `-b`/`-B` name that Git's branch-name check rejects (for example `''`, `'a b'`, `'HEAD'` or `'-D'`). Git hands that name to a `git branch` child without `--`, so a dash-prefixed name was read as a `git branch` option: `git worktree add -b -D <path> <branch>` deleted `<branch>`. `repo.worktree.add()` now refuses an empty `branch` instead of dropping it, and passes `branch` together with `orphan` as `--orphan -b <branch>` instead of ignoring it.
- Without `-b`, `-B`, `--detach` or a commit-ish, Git names the branch after the path's last component. `repo.worktree.add()` and strict `worktree add` refuse a path whose last component Git rejects as a branch name, such as `../-D` or `../HEAD/`. Leading and trailing separators are left to Git: Git 2.55 keeps a leading one and a trailing one after an inner separator in the name, so it refuses `/dir` or `../dir/` but accepts `dir/`, while Git 2.56 drops them. A backslash is read as a separator on every platform, so on POSIX, where Git keeps `foo\bar` whole and refuses it as a branch name, that refusal is also left to Git.
- With a commit-ish, Git silently replaces the `-b`/`-B` name with the commit-ish when the commit-ish does not resolve but names a unique remote-tracking branch; `repo.worktree.add()` and strict `worktree add` still refuse an invalid `-b`/`-B` name there.
- Strict `worktree add` refuses a commit-ish starting with `-` (other than `-`) even after `--`, because Git passes it to the same `git branch` child, and refuses `--track`/`--no-track` with `--detach`, which Git always rejects (also in `repo.worktree.add()`).
- `repo.worktree.prune()` and strict `worktree prune`/`worktree list` refuse, at run time, an `--expire` value that Git reports as a malformed expiration date.
- Strict `worktree` requires a registered subcommand, and the subcommands accept Git's help words and completion helpers where Git's option parser exits on them.
- `worktree` and its eight subcommands are complete under docs/design/audit-completion.md, checked against independent Git 2.55.0 outcomes (scripts/worktree-closure-corpus.mjs).
