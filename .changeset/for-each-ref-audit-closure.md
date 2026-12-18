---
'type-git': patch
---

Audit `for-each-ref` against Git 2.55.0. The strict `command()` now refuses, before Git starts, a final `--no-format` (Git 2.55.0 crashes with a segmentation fault on it, in `git refs list` too), a `--format` that `verify_ref_format` refuses (an unknown or malformed atom, or `%(rest)`), a bare `%(raw)` with `--python`, `--shell` or `--tcl`, and a `--sort` key that is not a ref-filter atom. `git refs list` gets the same checks, since it shares the parser; its audit is still open.
