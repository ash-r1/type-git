---
'type-git': patch
---

`repo.lfs.unlock(pathOrId, { id })` now sends the lock ID attached to its flag (`--id=<id>`) and no path operand. It used to send a bare `--id` before `--force` or `--remote`, so git-lfs read the next flag as the ID and refused the call with "Exactly one of --id or a set of paths must be provided". With `id` set, `pathOrId` must be the same ID or empty; a different value throws `GitArgumentError`, since git-lfs unlocks either one ID or a set of paths. `repo.lfs.lock()` now reads the array that `git lfs lock --json` prints in git-lfs 3 (it used to parse the output as one lock and failed on it), and still reads the single object older releases print. `repo.lfs.lock()` and `repo.lfs.locks()` now attach their `--remote`, `--path` and `--id` values as well.

A negative `limit` for `lfs locks` is now refused where git-lfs 3.8.0 refuses it: a server search and a `--verify` search panic on it (`--verify --local` is refused before that), and a plain `--cached` search exits 2 with "can't search cached locks when filter or limit is set". `--local` accepts it, and so does `--cached --json`, which git-lfs answers with exit 0 and the locks it found, hiding that refusal. `repo.lfs.locks()` always sends `--json`, but its option check follows the `json` option as given, so it refuses a negative limit unless `local` is set or `cached` comes with `json: true`.

`lfs lock`, `lfs locks` and `lfs unlock` are now audited against git-lfs 3.8.0 with a closure over every refusal site and an independent native corpus.
