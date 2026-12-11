---
'type-git': patch
---

Check the `maintenance` subcommands `run`, `start`, `stop`, `register`, `unregister` and `is-needed` against Git 2.55.0 and close their audits. The strict API now refuses `--no-schedule`, `--no-task` and `--no-scheduler` where Git reaches them, so internal help given earlier still exits, and accepts `--help-all` and the completion helpers (as the sole word) as Git does. Internal help now exits at its position in every one of these subcommands.
