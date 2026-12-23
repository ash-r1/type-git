---
'type-git': patch
---

Strict `commit-graph write` now refuses a malformed `--expire-time` value and an empty `--object-dir` (also on `commit-graph verify`), as Git does; `commit-graph verify` accepts `--help-all`, and all three `commit-graph` commands accept the sole-word completion helpers. The strict `commit-graph` dispatcher refuses `--object-dir` and `--no-object-dir` before the operation word, which Git 2.98 no longer reads; pass the option to `commit-graph verify` or `commit-graph write` instead. The `commit-graph`, `commit-graph verify` and `commit-graph write` audits are complete against Git 2.56.1.
