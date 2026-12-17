---
'type-git': patch
---

Refuse `--include`/`--exclude` pattern lists that make git-lfs 3.8.0 panic in `lfs fetch`, `lfs pull` and `lfs ls-files`, as `lfs migrate` already did. git-lfs hands each comma-separated pattern to wildmatch, which panics on an unknown or unclosed character class (`[[:bogus:]]`, `[[:alpha`) or on a range or escape that ends a path component (`x[a-`). `repo.lfs.fetch()`, `repo.lfs.pull()`, `repo.lfs.lsFiles()` and the strict `lfs fetch`, `lfs pull` and `lfs ls-files` grammars now refuse such a pattern before running Git. The audit records for these commands no longer say that any pattern is accepted.
