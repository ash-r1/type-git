---
'type-git': patch
---

New compile-time refusal of a value Git refuses: strict `command()` now checks a union of argument lists for a command that dispatches on a subcommand word (`stash`, `remote`, `notes`, `scalar`, ...) one list at a time. A list that named a subcommand accepted the whole union, so a union that also held a list Git refuses on its own compiled, as in `[{ operand: 'list' }] | [['-k'], ['-S'], { operand: 'tracked' }]` for `git stash` ("subcommand wasn't specified; 'push' can't be assumed").
