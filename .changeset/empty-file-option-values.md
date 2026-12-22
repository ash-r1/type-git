---
'type-git': patch
---

Refuse empty file names that Git can never use. The shared diff option `--output` opens its file while options are parsed, so `command()` now refuses an empty `--output` in every command that reaches it (diff, the plumbing diffs, log, show, format-patch, rev-list, shortlog, range-diff, blame, cherry-pick, revert, difftool and others), following each command's `-h` ordering. `clone` refuses an empty `--reference` (unless a later `--no-reference` clears it) and an empty `--separate-git-dir`, and `git.clone()` refuses an empty `reference` or `separateGitDir`.
