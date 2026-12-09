---
'type-git': patch
---

The strict `describe` now matches Git 2.55.0 in two more places, in types and at runtime. It refuses an empty operand outside `--contains`, which Git never resolves. While `--contains` is in effect, it refuses an operand that starts with `-` (other than a lone `-`), even after `--`: Git passes the operands to `git name-rev` without a separator, which would read such a word as an option such as `--annotate-stdin`. The describe audit now records a closure over its Git 2.55.0 source, checked against independent Git runs.
