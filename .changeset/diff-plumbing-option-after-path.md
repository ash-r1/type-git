---
"type-git": patch
---

Strict `diff-index` and `diff-files` now refuse an option word after the words Git always refuses there. Without `--`, Git's revision parser takes every word after the first word that is not a revision as a path and dies on a later option word ("must come before non-option arguments"). A word before an option in `diff-files`, or two words before an option in `diff-index`, is therefore always refused: either it is a revision count the command rejects, or a path makes the option die. `<rev>^@`, `--ignore-missing` and `--walk-reflogs` (`-g`) are still left to Git, and so is a help word anywhere in the words (after revisions Git prints the usage, which type-git treats as help). The revision counts now also count a lone `^@` (which is `^HEAD`) as one revision.
