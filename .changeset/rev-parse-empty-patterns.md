---
'type-git': patch
---

`revParse()` list queries with an empty pattern now run and return the list, as Git reads them. An empty `branches`, `tags` or `remotes` pattern was dropped together with the query, so the call ran a bare `git rev-parse` and returned `''` instead of the refs; Git reads `--branches=` (and the same for tags and remotes) as the option without a pattern. An empty `glob` was passed to Git, which reads it as every ref, but the result came back as one string instead of a list. An empty `exclude` is now passed as `--exclude=` instead of being dropped; Git excludes nothing with it, so the result is the same.
