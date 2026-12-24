---
"type-git": patch
---

Strict `command()` now treats the built-in aliases `stage` and `init-db` exactly like `add` and
`init`, which Git runs with the same functions: they gain the parser exit, `--help-all`, the
completion helpers and the rules they lacked. `stash show` now accepts `--end-of-options`, which
Git passes to the revision parser as log does. Note that Git then skips the `stash.showStat` and
`stash.showPatch` defaults, because any word it passes to the revision parser counts as an
explicit diff option, so `stash show --end-of-options` prints the patch.

`stage` and `init-db` are now audited against Git 2.56.1 with the closures of `add` and `init`.
