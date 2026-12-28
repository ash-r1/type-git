---
'type-git': patch
---

Type-check strict `command()` calls faster: the argument check now runs once the command name and the argument list are inferred, instead of also against every command while TypeScript infers them. The calls it accepts and refuses do not change. A file with one `command()` call checked about 1.4 million type instantiations before and about 0.2 million now.

Editors now complete the option words of an unfinished `command()` argument list: the overloads for every command come first, so the editor reads the named command's argument words instead of those of the overload for usage-only commands. The order does not change which calls are accepted.

A refused call still names the rule that its arguments break, also under TypeScript 7, which reports only the last overload: the text overload for every command is repeated last for that.
