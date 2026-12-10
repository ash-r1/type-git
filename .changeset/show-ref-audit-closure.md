---
'type-git': patch
---

Check `show-ref` against Git 2.55.0 and close its audit. Without `-q`, the strict `command('show-ref', …)` now refuses a `--verify` name that Git cannot read in any repository: a name outside `refs/` other than capitals and underscores (such as `main`), or a name that is not a valid reference name. A native corpus of 2,287 Git outcomes checks each option word with seventeen operand shapes, ordered pairs of known option words with no operand and one reference, and eleven fixed sequences.
