---
'type-git': patch
---

Check `merge-base` against Git 2.55.0 and close its audit. The strict `command('merge-base', …)` now refuses an empty revision in every mode, which Git can never resolve. A native corpus of 556 Git outcomes checks each option word with nine revision shapes, ordered pairs of known option words with zero to three revisions, each mode with four revisions, and ten fixed sequences.
