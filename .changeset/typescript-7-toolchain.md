---
'type-git': patch
---

Build type-git with TypeScript 7. The published JavaScript is unchanged, and the declaration files
differ only in quote style (some string literal types are printed with single quotes), so consumers
on earlier TypeScript versions keep the same types.
