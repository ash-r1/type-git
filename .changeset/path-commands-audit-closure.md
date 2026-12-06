---
'type-git': patch
---

`repo.clean()` now refuses an empty path before running Git, since Git refuses an empty pathspec.

The strict `clean` and `rm` refuse an empty path operand, also after `--`, as Git 2.55.0 does. The strict `rm` no longer requires a path operand: below the top level of the work tree Git takes the current directory as the pathspec, so `rm -r` without paths succeeds there, and only Git can tell whether "No pathspec was given" applies. The clean, rm and mv audits now record closures over their Git 2.55.0 source, checked against independent Git runs, including pathspec magic and paths outside the repository. `clean` without `-f`, `-n` or `-i` is still left to Git, since `clean.requireForce` comes from configuration.
