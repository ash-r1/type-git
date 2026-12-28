---
'type-git': patch
---

Fix for a valid call refused at compile time: strict `command(repo, 'stash', ...)` accepts `--end-of-options` in the implicit push, as Git 2.56.1 does: `stash --end-of-options` and `stash -q --end-of-options -- <path>` were refused. Paths after the marker still need a leading `["--"]` unless patch mode is active, as without it.
