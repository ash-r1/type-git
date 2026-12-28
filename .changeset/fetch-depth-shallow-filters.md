---
'type-git': patch
---

`fetch()` and `pull()` refuse `depth`, a nonzero `deepen` or `unshallow` together with `shallowSince` or `shallowExclude`, at compile time and at runtime (`fetch.depth-shallow-since-exclude`, `pull.depth-shallow-since-exclude`). Git sends both to the server, and `git upload-pack` has refused the pair with "deepen and deepen-since (or deepen-not) cannot be used together" since Git 2.11, which added `--shallow-since`. `clone()` still accepts the pair: a clone from a local path ignores both with a warning, while a clone through a transport (including `file://`) is refused by `git upload-pack` as above. An empty `shallowSince`, which type-git does not send, does not count.

A variable of a wide type for one of these options, such as `boolean`, `number`, `string`, `string | Date` or `string[]` (`{ depth: n, shallowSince: since }` with `n: number | undefined`), no longer compiles, because the types cannot tell whether it sends the option; narrow it first.
