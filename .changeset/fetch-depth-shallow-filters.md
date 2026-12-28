---
'type-git': patch
---

`fetch()` and `pull()` refuse `depth`, a nonzero `deepen` or `unshallow` together with `shallowSince` or `shallowExclude`, at compile time and at runtime (`fetch.depth-shallow-since-exclude`, `pull.depth-shallow-since-exclude`). Git sends both to the server, and `git upload-pack` has refused the pair with "deepen and deepen-since (or deepen-not) cannot be used together" since Git 2.11, which added `--shallow-since`. `clone()` still accepts the pair, because a clone from a local path ignores both.
