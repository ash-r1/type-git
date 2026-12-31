---
'type-git': patch
---

Strict `command()`: completing the command name in an editor no longer checks the argument list
against every command, which took several seconds for each completion (about 3.5 s to about 0.7 s
with the package's declarations). A command name typed as the whole `GitCommandName` now gets only
the word check of the arguments at compile time; the run-time check is unchanged.
A command name typed `any` stays refused.
