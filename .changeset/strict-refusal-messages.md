---
'type-git': patch
---

When strict `command()` refuses a literal argument list, the compile error now names the command and, when one of the command's final rules refuses the list, that rule's reason, instead of saying only that the arguments are not assignable to `never`. For example, `command(repo, 'push', [['--all'], { operand: 'origin' }, { operand: 'main' }])` reports `RefusedCommandArguments<"push", "Bulk pushes cannot specify explicit refspecs.">`. Accepted and refused calls are the same as before; only the message changes. A refusal that no final rule explains (a word out of place, an option without its value, a NUL, or a value Git cannot parse) gives a general reason, and so does a command written as a subcommand operand (`command(repo, 'worktree', [{ operand: 'add' }, ...])`); write the subcommand in the name (`'worktree add'`) to get the rule's reason.
