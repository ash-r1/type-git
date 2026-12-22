---
'type-git': patch
---

Audit `push` against Git 2.56.1 again. Git 2.56 refuses a repository word such as `origin/main`
that looks like `<remote>/<ref>` for a configured remote, unless it is an existing path or the
`pushRepoLooksLikeRef` advice is off. That refusal depends on configuration and the file system,
so it is left to Git; the native push corpus now covers it and runs on Git 2.56.1.
