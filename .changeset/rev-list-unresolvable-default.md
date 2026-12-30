---
"type-git": patch
---

strict `command()` now refuses a `rev-list` `--default` that never resolves (such as `~1`, `:`, any name starting with `^`, a range such as `HEAD..HEAD`, or a `^!`, `^@` or `^-` suffix, which Git does not read in `--default`) when no revision operand, `--merge`, ref selector or `--stdin` is given, because Git then falls back to it and dies.
