---
'type-git': patch
---

`repo.lfs.unlock(pathOrId, { id })` now sends the lock ID attached to its flag (`--id=<id>`) and no path operand. It used to send a bare `--id` before `--force` or `--remote`, so git-lfs read the next flag as the ID and refused the call with "Exactly one of --id or a set of paths must be provided". With `id` set, `pathOrId` must be the same ID or empty; a different value throws `GitArgumentError`, since git-lfs unlocks either one ID or a set of paths. `repo.lfs.lock()` and `repo.lfs.locks()` now attach their `--remote`, `--path` and `--id` values as well.

A negative `limit` for `lfs locks` is now refused where git-lfs 3.8.0 refuses it: it panics on a negative limit for a server search and for any `--verify` search, and a plain `--cached` search exits 2 with "can't search cached locks when filter or limit is set". The strict API still accepts `--cached --json` with a negative limit, which git-lfs answers with exit 0, and `--local`. The light API, which always sends `--json`, refuses a negative limit unless `local` is set, because that `--json` would hide git-lfs's refusal behind an empty result.

`lfs lock`, `lfs locks` and `lfs unlock` are now audited against git-lfs 3.8.0 with a closure over every refusal site and an independent native corpus.
