---
"type-git": patch
---

strict `command()` now accepts any option word after a reached `-h`, `--help` or `--help-all` (for example `command(repo, 'remote remove', [['--help'], ['--end-of-options']])` or `command(repo, 'commit', [['-h'], ['--unknown']])`), as Git does: its option parser exits there and never reads the later words. An unknown option before the help word is still refused, a known option keeps its value shape, and a first-word `--help` of a single-word command still goes to `git help`, whose own options are checked.
