---
"type-git": patch
---

`pull()` accepts `rebase: 'no'`, which passes `--no-rebase`: the pull merges whatever
`pull.rebase` and `branch.<name>.rebase` say, and Git 2.34 and later no longer refuse to reconcile
divergent branches when none of `pull.rebase` and `pull.ff` is configured. `rebase: false` still
passes nothing and leaves the choice to that configuration, as before.
