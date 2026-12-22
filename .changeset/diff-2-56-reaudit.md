---
'type-git': patch
---

Audit `diff` against Git 2.56.1 again. Its native corpora now run on Git 2.56.1 and record that
`--graph-indent` and `--no-graph-indent` require `--graph`, which the strict grammar already
refuses. The new refusal for a commit whose tree cannot be read is left to Git, like the other
object-kind refusals.
