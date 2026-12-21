---
'type-git': patch
---

Check `shortlog` against Git 2.55.0 and record its audit. A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted, as Git accepts it. Outside a repository the strict API now also refuses `--` and the ref-selection pseudo-options (`--all`, `--not`, `--glob` and the like), which Git leaves over there, and, because Git then always reads the log from stdin, a trailer or format group or more than one group, following the groups in argument order (`-c` adds the committer group, `--no-committer` removes it and `--no-group` removes every group). Inside a repository the refusals that depend on whether stdin is a terminal are left to Git.
