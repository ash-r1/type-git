---
"type-git": patch
---

Audit `lfs fetch`, `lfs pull`, `lfs push`, `lfs checkout` and `lfs prune` against git-lfs 3.8.0, and fix the convenience API for `lfs push`, `lfs fetch` and `lfs prune`.

- `repo.lfs.push({ objectId })` and `repo.lfsExtra.preUpload({ oids })` now refuse an object ID that is not 64 lowercase hexadecimal digits. `git lfs push --object-id` joins the ID into a path below `.git/lfs/objects` without checking its form. An ID such as `../../../file` therefore named a file outside the object store, which lfs push uploaded; to a `file://` remote it also wrote the file outside that remote's object store. The strict `lfs push` command refuses the same operands under `--object-id`.
- `repo.lfs.push({ ref, stdin: true })` now refuses a dash-prefixed ref or one with a line feed. It already did so without `stdin`.
- `repo.lfs.fetch()` now refuses `json` together with `prune`, which git-lfs rejects.
- `repo.lfs.prune()` sent `--verify-unreferenced` and `--when-unverified=panic|ignore`, which git-lfs refuses. It now sends `--verify-unreachable` for the new `verifyUnreachable` option and accepts `whenUnverified: 'halt' | 'continue'`. The old `verifyUnreferenced`, `'panic'` and `'ignore'` are deprecated aliases that send `--verify-unreachable`, `halt` and `continue`, and any other `whenUnverified` value is refused before git-lfs runs.
- The strict `lfs fetch` and `lfs push` commands refuse a dash-prefixed remote or reference operand, even after `--`. git-lfs resolves a reference with `git rev-parse <ref>`, which reads `--all` or `--branches` as an option and runs the command for every ref.
- The audit ledger closes these five scopes. The evidence is a corpus of git-lfs runs, each against a local bare remote.
