---
'type-git': patch
---

Accept `['--end-of-options']` in strict `command(repo, 'diff', ...)`, as Git does. A later `--` is the path separator, spelled `['--']`. An operand `--no-index` before `--` after the marker is refused: Git's scan for `--no-index` reads past the marker, so the operand would switch to the no-index mode. Strict calls also type-check faster: a rule that needs an option no call state has set is no longer evaluated.
