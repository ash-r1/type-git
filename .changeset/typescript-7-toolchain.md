---
'type-git': patch
---

Build type-git with TypeScript 7. The published JavaScript is unchanged and the declaration files
differ only in quote style (`'` instead of `"` in string literal types), so consumers on earlier
TypeScript versions keep the same types.
