---
'type-git': patch
---

Check the 10 `notes` subcommands against Git 2.55.0 and close their audits. The strict API now refuses, at runtime and for literal types, what Git refuses from argv alone: an empty object name, an empty `-F`/`--file` path, an empty `-C`/`-c` object, and an empty `notes merge` ref. As a type-git restriction, the subcommands that write a notes ref (`add`, `append`, `edit`, `copy`, `remove`, `prune`, and `merge` without `--commit` or `--abort`) also refuse a `--ref` whose expansion under `refs/notes/` is not a valid ref name (for example `''` or `a..b`), because Git cannot write it; `notes list`, `notes show` and `notes get-ref` still accept any value, so revision syntax such as `commits@{1}` keeps working for reading. Internal help, `--help-all` and the completion helpers now exit at their position.
