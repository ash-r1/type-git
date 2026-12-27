---
"type-git": patch
---

Strict `command()` now accepts `--end-of-options` in stash apply, drop, pop, branch, clear and save, as Git does. A later `--` is a stash revision or message word there, spelled `{ operand: '--' }`. The implicit push `stash --end-of-options`, stash store and stash create still refuse the marker, as before.
