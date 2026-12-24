---
"type-git": patch
---

Strict `command()` treats a repeatable flag that its `--no-` form resets (an empty list) as unset, as Git does with a count of 0, in rules that depend on whether an option is given.
