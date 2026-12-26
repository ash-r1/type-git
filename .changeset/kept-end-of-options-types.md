---
"type-git": patch
---

The strict `command()` types now refuse what the builder already refuses after a typed `['--end-of-options']` in `log`, `show`, `whatchanged`, `reflog` (and `reflog show`), `stash show` and `stash list`: an option tuple after the marker, even after `['--']`, and an operand `--` before the separator. These calls type-checked and then failed at run time. Help before the marker still exits, as before.
