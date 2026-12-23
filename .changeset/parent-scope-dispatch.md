---
'type-git': patch
---

Audit the parent scopes of `notes`, `maintenance`, `sparse-checkout` and `bisect` against Git
2.56.1. These roots now dispatch a registered subcommand to its own grammar, like `worktree` and
`remote`, so every word after the subcommand (for example after `maintenance run`,
`maintenance start`, `sparse-checkout set`, `notes add` or `bisect start`) is checked by that
subcommand: options are typed tuples, and a literal operand that Git would read as an option
(such as `{ operand: '--task=gc' }`) is now refused. A help word after the subcommand is accepted,
`--git-completion-helper` is accepted as a single word, and `notes --ref <ref>` may precede a
subcommand. A word after `--` is never dispatched, as in Git: it is refused as an unknown
subcommand (this also fixes `remote -- <subcommand>`, which was accepted). `maintenance` and
`sparse-checkout` require a subcommand, `notes` without one accepts no operand, and `bisect`
refuses `help` and any first word that `bisect start` could never record as a term (an invalid
term name, or a subcommand name after `--`); other `bisect` words stay accepted as terms.
