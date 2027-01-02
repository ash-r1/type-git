---
'type-git': patch
---

Add `GitError.isCertificateProblem()` and `GitError.isRemoteRepositoryNotFound()`. The first is `true` when Git's HTTPS transport could not verify the server's certificate (`fatal: unable to access '<url>': SSL certificate problem: ...`, a host name the certificate does not name, GnuTLS's and Schannel's verification failures) or the server's key does not match `http.pinnedPubkey`; the second when Git's HTTP(S) transport found no repository at the URL (`fatal: repository '<url>' not found`, HTTP 404), which many hosting services also answer for a repository the credentials may not see. Only Git's own HTTP(S) transport is covered: ssh and git-lfs failures are `false`. The `category` of these errors does not change.
