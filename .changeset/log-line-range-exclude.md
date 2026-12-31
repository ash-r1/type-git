---
'type-git': patch
---

`logLineRange()` takes `exclude`, which Git accepts next to `-L` and ignores without a ref selector,
instead of refusing it. Behavior change: `log()` passes `exclude` to Git also when no selector
(`all`, `branches`, `tags`, `remotes`, `glob`) is set; Git ignores it there, so the result is the
same.
