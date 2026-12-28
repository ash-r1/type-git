---
'type-git': patch
---

Type-check strict `command()` calls faster: the argument check now runs once the command name and the argument list are inferred, instead of also against every command while TypeScript infers them. The calls it accepts and refuses do not change. A file with one `command()` call checked about 1.4 million type instantiations before and about 0.2 million now.
