---
'type-git': patch
---

`repo.cherryPick()` and `repo.revert()` now refuse, before running Git, an empty commit list outside `abort`, `continue` and `skip` (Git prints usage) and an empty commit (Git reads it as a bad revision). They no longer refuse `strategy`, even an empty one, together with `abort`, `continue` or `skip`: Git applies `--strategy` after checking the control options and ignores it there, so it accepts the combination.

The strict `cherry-pick` and `revert` now match Git 2.55.0 for every argument refusal that does not depend on the repository, in types and at runtime: an empty revision anywhere (also after `--`), `-<n>` with `--quit`, `--continue`, `--abort` or `--skip`, and a replay whose only revision options (such as `--no-walk`, `--reverse` or `-1`) add no commit. A commit set whose only inputs are negated (`--not`, `^<rev>`) is still left to Git, which refuses it as an empty commit set. The cherry-pick and revert audits now record a closure over their Git 2.55.0 source, checked against independent Git runs.
