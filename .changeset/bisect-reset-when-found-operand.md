---
'type-git': patch
---

`bisect start` no longer refuses a `--reset-when-found` value that follows an operand. Git parses
such a word as an option only when every earlier word names a commit; after any other word it is a
pathspec, so the typed API now leaves the value to Git there. Before the first operand the value is
still checked to be `original` or `found`.
