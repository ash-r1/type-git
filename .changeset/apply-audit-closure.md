---
'type-git': patch
---

Check `apply` against Git 2.55.0 and close its audit. The strict API now refuses, at runtime and for literal types, a `--directory` value whose `..` climbs above its start (such as `..` or `a/../..`), which Git refuses at that position, and an empty patch file name. Template literal types whose text is not fixed are left to the runtime check. `--no-whitespace` and `--no-directory`, which make Git abort, are refused only where Git reaches them, so internal help given earlier still exits; `--help-all` and the completion helpers (as the sole word) are accepted as Git does.
