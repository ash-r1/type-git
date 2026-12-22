---
'type-git': patch
---

Move the audit baseline from Git 2.55.0 to Git 2.56.1. The strict option grammar now follows the
Git 2.56.1 option tables: `add --resolved`, `branch --delete-merged`, `--dry-run` and `--forked`,
`repack --drop-filtered` and `--dry-run`, `replay --linearize`, `imap-send --draft`, the short
`-i` of `submodule--helper update` and the new `refs create`, `refs delete`, `refs update`,
`refs rename` and `history drop` subcommands are typed (`history drop` also through the
`history` root; the `refs` operations check their operand count and refuse an empty final
`--message`), the revision options `--graph-indent` and `--no-graph-indent` are typed and
require `--graph` as in Git, and abbreviated long options that Git 2.56 finds ambiguous (for
example `branch --del`) are refused. A `rev-list` path after `--` spelled `--missing-only`, which
the Git 2.56 raw pre-scan reads as the option, is refused like the other pre-scan words.

Scopes whose audited Git code did not change, or changed only by refactoring, keep their audit;
33 scopes that Git 2.56 changed (`add`, `diff`, `branch`, `push`, `mv`, `apply`, `config`,
`config edit`, `worktree add`, `stash` and five of its subcommands, `submodule update`, `gc`,
`maintenance run`, `maintenance is-needed`, `rev-list` and the bisect subcommands) are listed as
being re-audited. Until then the new `branch` modes and `add --resolved` follow only the option
table (an empty `--forked` value is refused): their mode and conflict rules are not modeled yet.
