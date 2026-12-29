---
'type-git': patch
---

Strict `command()` accepts `['--end-of-options']` in `rev-list` and `rev-parse`, as Git does
(for example `git rev-list --end-of-options HEAD`), at compile time and at runtime. Later words are
revisions, as in `log`:

- An operand that starts with `-` is accepted there unless no ref can have that name.
- A later path separator is spelled `['--']`; `{ operand: '--' }` after the marker is refused.
- An option after the marker is refused, because Git reads it as a revision word.
- In `rev-list`, a word spelled `-z`, `--exclude-promisor-objects`, `--missing=<action>` or
  `--missing-only` is refused after the marker, because rev-list scans every word for these
  options before it reads the revisions.

`rev-parse` prints the marker, as it prints `--`, unless `--verify`, `--short` or `--revs-only`
hides it.
