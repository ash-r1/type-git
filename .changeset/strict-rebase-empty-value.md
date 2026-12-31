---
"type-git": patch
---

Strict `command()` no longer refuses `rebase --empty=<value>` (for example
`command(repo, 'rebase', [['--empty', 'drop'], { operand: 'main' }])`). The check that decides
whether cherry-pick's first parser pass sees `--empty` also ran for rebase, where it treated
`--empty` as an unknown option. rebase refuses unknown options in its only pass, so its `--empty`
is always registered; the command now runs as plain `git rebase --empty=drop main` does.
