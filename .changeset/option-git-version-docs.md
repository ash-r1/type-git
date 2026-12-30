---
'type-git': patch
---

Note the Git release each lightweight option needs when it is newer than Git 2.25, the oldest supported release (for example `fetch`'s `atomic` needs Git 2.31, `push`'s `branches` Git 2.41, `revert`'s `reference` Git 2.37 and `cherryPick`'s `empty` Git 2.45), and correct `clone`/`init`'s `refFormat` to Git 2.44 (`reftable` from 2.45). Also note that the `zdiff3` conflict style needs Git 2.35, the `ort` strategy Git 2.31 (Git 2.30 knows the name but cannot merge with it), `init`'s `sha256` object format Git 2.29, and `rebase`'s `empty: 'stop'` Git 2.45.
