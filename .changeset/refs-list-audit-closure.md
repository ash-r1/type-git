---
'type-git': patch
---

Audit `refs list` against Git 2.55.0. It runs the same option parser as `for-each-ref`, so it already had the same checks (including the refusal of a final `--no-format`, which crashes Git 2.55.0); independent `git refs list` runs now witness them and the scope is recorded as audited.
