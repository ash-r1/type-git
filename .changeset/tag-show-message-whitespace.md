---
'type-git': patch
---

`tagShow()` keeps the whitespace a tag message starts and ends with, and removes only the closing newline. It trimmed the message, so a message written with leading spaces (or with `--cleanup=verbatim`) read back changed.
