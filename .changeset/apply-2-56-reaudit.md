---
'type-git': patch
---

Audit `apply` against Git 2.56.1 again. Its option table is unchanged; the one new refusal, a
binary hunk too large to apply, depends on the patch text and is left to Git. The native apply
corpus runs on Git 2.56.1 and counts a usage printed with exit 0 as a help exit, as Git 2.56
does.
