---
'type-git': patch
---

Check `shortlog` against Git 2.55.0 and record its audit. A sole `--git-completion-helper` or `--git-completion-helper-all` is now accepted, as Git accepts it; every other argv decision already matched Git. The refusals that depend on stdin not being a terminal (a log read from stdin with several groups or a trailer or format group) are left to Git.
