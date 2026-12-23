---
"type-git": patch
---

`push()` now refuses a `forceWithLease` whose `refname` is not a valid ref name (for example `''`, `a..b` or `main~1`) with `GitArgumentError`, before running Git. Git 2.98 refuses such a lease itself; earlier releases silently ignore it, so the push is not forced and fails as non-fast-forward instead of reporting the bad name.
