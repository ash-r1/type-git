---
'type-git': patch
---

`bisect start` no longer refuses a `--reset-when-found` value that follows an operand when no `--`
is given. Git then parses that word as an option only when every earlier operand names a commit;
otherwise it is a pathspec, so the typed API leaves the value to Git. Before the first operand, or
anywhere when a `--` follows, the value is still checked to be `original` or `found`. The value type
of `--reset-when-found` in `GitCommandArgument` widens from `'original' | 'found'` to `string`; the
checked argument types still refuse other values where Git always does.
