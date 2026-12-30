---
'type-git': patch
---

The descriptions of `branchList()`, `branchCreate()` and `branchDelete()` options say where Git ignores them: `quiet` changes nothing in a listing, `createReflog` changes nothing where `core.logAllRefUpdates` already creates the reflog (the default in a repository with a working tree), and `force` changes nothing with `remote`. They also say that Git before 2.29 refuses `noMerged` with `merged`, and that Git before 2.36 does not know `recurseSubmodules`.
