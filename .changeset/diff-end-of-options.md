---
'type-git': patch
---

Accept `['--end-of-options']` in strict `command(repo, 'diff', ...)` and `'diff --no-index'`, as Git does. In `diff` a later `--` is the path separator, spelled `['--']`; in `diff --no-index` it is a path, spelled `{ operand: '--' }`. An operand `--no-index` before `--` after the marker is refused: Git's scan for `--no-index` reads past the marker, so the operand would switch to the no-index mode. Strict calls also type-check faster: a rule that needs an option no call state has set is no longer evaluated. `stash list` now accepts an operand starting with `-` after `['--end-of-options']`, which Git reads as a revision, as log does.
