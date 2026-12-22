---
'type-git': patch
---

Audit `config` and `config edit` against Git 2.56.1 again. Their option tables are unchanged.
From Git 2.56 a failing editor makes `config edit` and `config --edit` exit 255 instead of 0;
the editor comes from the environment, so this is left to Git. The native config corpus runs on
Git 2.56.1.
