---
'type-git': patch
---

The types now refuse a literal `commit --date` value that Git cannot read as a date (no digit and no date word, as in `'main'`), and a literal `branch --sort` key in list mode whose atom name Git does not know (as in `'x'`). The runtime already refused both, and so does Git 2.56.1 ("invalid date format", "unknown field name"). This also applies to the `date` option of `commit()`. Values typed as `string` are still checked at runtime only, and so are the arguments of a known sort atom.
