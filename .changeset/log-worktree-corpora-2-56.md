---
'type-git': patch
---

Record the `log`/`show` option corpus and the `worktree` parser corpus on the baseline Git
(2.56.1). The `log`/`show` corpus now covers `--graph-indent` and `--no-graph-indent`, which
require `--graph`; the `worktree` corpus picks up the help probes that Git 2.56 answers with exit
status 0. The strict grammar already matched both.
