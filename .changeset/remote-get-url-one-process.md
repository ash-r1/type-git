---
'type-git': patch
---

`remoteGetUrl(repo, name, { allowMissing: true })` runs one Git process (behavior change). It
resolves `undefined` when Git exits with 2, which Git 2.30 and later do only for a remote that is
not configured. Git before 2.30 exits with 128 for a missing remote as for any other failure, and
the call no longer asks `git remote` to tell them apart: it throws. On such a Git, `remoteList()`
tells whether the remote is configured (a remote defined only in global or system configuration
is listed there, but `get-url` still fails for it).
