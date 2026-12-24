---
'type-git': patch
---

Type-checking a project that imports `type-git/strict` is lighter when `skipLibCheck` is off. The
declaration check no longer has to prove that every derived option spec satisfies the option spec
type (about 12.6 s and 1.5 GB down to 8.5 s and 1.1 GB for a small program on TypeScript 5.9).
What `command()` accepts and refuses is unchanged.
