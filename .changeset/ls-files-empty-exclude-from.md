---
'type-git': patch
---

Refuse an empty `ls-files -X` / `--exclude-from` value in the strict API: Git reads the exclude file while it parses options and always fails for an empty name, even before a later `-h`.
