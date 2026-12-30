---
"type-git": patch
---

`commit` now refuses a `--date` whose last `never` is followed only by month names (for example `never jan`), before running Git. A month name only sets the month, so the date stays in 1970 and Git always refuses it.
