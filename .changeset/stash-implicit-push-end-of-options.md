---
'type-git': patch
---

Accept `--end-of-options` in the implicit push of strict `command(repo, 'stash', ...)`, as Git 2.56.1 does: `stash --end-of-options` and `stash -q --end-of-options -- <path>` were refused. Paths after the marker still need a leading `["--"]` unless patch mode is active, as without it.
