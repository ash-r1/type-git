---
'type-git': patch
---

The strict `command()` refuses a negative revision after `--walk-reflogs` (`-g`), and in
`reflog show`, where Git dies with "cannot walk reflogs for": a `^<rev>`, a `<a>..<b>` or
`<a>...<b>` range, or a revision after an odd number of `--not` that comes before an explicit
`--` or after `--end-of-options`. The order is checked at run time only.
