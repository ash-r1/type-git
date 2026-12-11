---
'type-git': patch
---

The strict `grep` now matches Git 2.55.0 in more places. In types and at runtime, `(`, `)`, `--and` or `--not` alone now count as a pattern list, as in Git, so the first operand is not required to be the pattern. At runtime, it also checks the pattern expression that Git compiles from `-e`, `(`, `)`, `--and` and `--not` (for example an unmatched `(` or a trailing `--and`), refuses an empty word after the pattern and an empty `-f` file name (at its position, as Git does), and refuses a revision before `--` with `--no-index` or `--untracked` (a separator token counts as that `--`, as Git sees it). The grep audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.
