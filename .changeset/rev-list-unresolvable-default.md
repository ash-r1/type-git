---
"type-git": patch
---

strict `command()` now refuses a `rev-list` `--default` that never resolves (such as `~1`, `:`, `HEAD^-0` or any name starting with `^`) when no revision operand, `--merge`, ref selector or `--stdin` is given, because Git then falls back to it and dies.
