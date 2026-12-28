---
'type-git': patch
---

Classify two ssh failures that real OpenSSH runs showed in the wrong category. A host key that
OpenSSH refuses (unknown with strict checking, or changed) is now `auth` instead of a retryable
`network` error, as retrying cannot help until the key is checked. An ssh connection that breaks
off after the transfer started (`Connection to <host> closed by remote host.`, a keepalive
timeout, or Git's `unexpected disconnect while reading sideband packet`) is now `network`
instead of `unknown`, matching an HTTP transfer that breaks off.
