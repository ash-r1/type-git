---
'type-git': patch
---

`repo.lfs.unlock(pathOrId, { id })` now sends the lock ID attached to its flag (`--id=<id>`) and no path operand. It used to send a bare `--id` before `--force` or `--remote`, so git-lfs read the next flag as the ID and refused the call with "Exactly one of --id or a set of paths must be provided". With `id` set, `pathOrId` must be the same ID or empty; a different value throws `GitArgumentError`, since git-lfs unlocks either one ID or a set of paths. `repo.lfs.lock()` now reads the array that `git lfs lock --json` prints in git-lfs 3 (it used to parse the output as one lock and failed on it), and still reads the single object older releases print. `repo.lfs.lock()` and `repo.lfs.locks()` now attach their `--remote`, `--path` and `--id` values as well. `repo.lfs.unlock()` and `repo.lfs.locks()` read each option once, so an option a getter provides is sent with the value that was checked.

A negative `limit` for `lfs locks` is now refused where git-lfs 3.8.0 refuses it: a server search and a `--verify` search panic on it (`--verify --local` is refused before that), and a plain `--cached` search exits 2 with "can't search cached locks when filter or limit is set". `--local` accepts it, and so does `--cached --json`, which git-lfs answers with exit 0 and an empty list, hiding that refusal. `repo.lfs.locks()` always sends `--json` and checks its options with it, so it accepts a negative limit with `local`, or with `cached` (and no `verify`), which resolves to no locks.

`lfs lock`, `lfs locks` and `lfs unlock` are now audited against git-lfs 3.8.0 with a closure over every refusal site and an independent native corpus.
