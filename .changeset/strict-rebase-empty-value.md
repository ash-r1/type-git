---
"type-git": patch
---

Strict `command()` no longer refuses `rebase --empty=<value>` (for example
`command(repo, 'rebase', [['--empty', 'drop'], { operand: 'main' }])`). Strict observes whether
the selected Git's cherry-pick initial parser registers `--empty` (before Git 2.45 it leaves the
option to a later parser), and it applied that older-parser profile to rebase as well, where it
made `--empty` an unknown option. The profile now applies only to cherry-pick, so rebase no longer
runs that observation, and whether rebase accepts `--empty` is left to the selected Git, as with
plain `git rebase --empty=drop main`.
