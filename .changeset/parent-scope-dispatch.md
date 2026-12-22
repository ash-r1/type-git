---
'type-git': patch
---

Audit the parent scopes of `notes`, `maintenance`, `sparse-checkout` and `bisect` against Git
2.56.1. These roots now dispatch a registered subcommand to its own grammar, like `worktree` and
`remote`, so words after `maintenance run`, `sparse-checkout set` or `notes add` are checked by
that subcommand (options are typed tuples; a literal operand that Git would read as an option is
refused), a help word after the subcommand is accepted, `--git-completion-helper` is accepted as a
single word, and `notes --ref <ref>` may precede a subcommand. `notes` without a subcommand still
accepts no operand, `maintenance` and `sparse-checkout` require a subcommand, and `bisect help`
is refused (Git prints usage and fails); other `bisect` words stay accepted as bisection terms.
