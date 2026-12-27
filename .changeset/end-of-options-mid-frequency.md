---
"type-git": patch
---

Strict `command()` accepts `['--end-of-options']` in the audited mid-frequency commands, as Git 2.56.1 does: am, apply, cherry-pick, revert, clean, config and its subcommands, describe, format-patch, grep, ls-files, ls-remote, mv, notes and notes add, rm, tag, remote and its subcommands, and the worktree subcommands. A later `--` is spelled the way the command reads it: `{ operand: '--' }` where it is an ordinary word, `['--']` where grep (right after the marker, or after a `--` it skips before a positional pattern) or format-patch take it as the separator; cherry-pick and revert refuse `['--']` (a revision word to Git), and remote update keeps refusing both spellings because it forwards its words to fetch.
