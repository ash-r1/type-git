---
'type-git': patch
---

Strict `command()` accepts `['--end-of-options']` in `rev-list` and `rev-parse`, as Git does
(for example `git rev-list --end-of-options HEAD`), at compile time and at runtime. Later words are
revisions, as in `log`: an operand that starts with `-` is accepted there, a later path separator
is spelled `['--']` (`{ operand: '--' }` after the marker is refused), and an option after the
marker is refused, as Git refuses it.
