---
'type-git': patch
---

The strict `blame` now matches Git 2.55.0 in more places. In types and at runtime, it refuses an empty operand (as the path or a revision), an empty `--ignore-rev`, an empty `-S` file name, `--reverse` with only a path and no ref option (Git has no commit to start from), and the `-- <path> <rev>` form together with a revision pseudo-option such as `--all` or `--not` (Git prints usage). At runtime, it checks the whole `-L` syntax that Git checks before reading the file (for example `-L x`, `-L 1,x` or an unterminated `/regex`); the compiler still checks only its numeric part. The blame audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.
