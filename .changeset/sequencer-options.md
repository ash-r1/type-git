---
"type-git": patch
---

Add the remaining sequencer and merge options. `cherryPick`, `revert` and `rebase` take `quit: true` (`--quit`), which is refused together with another control mode or an option Git rejects with it; `cherryPick` takes `keepRedundantCommits`; `rebase` takes `trailer` (one or more `--trailer`, Git 2.54+, merge backend only; empty or multi-line trailers are refused); `merge` takes `file` (`--file`, message from a file); and `stash.apply` takes `labelOurs`, `labelTheirs` and `labelBase` for the conflict markers (Git 2.55+), refusing labels with a line break.
