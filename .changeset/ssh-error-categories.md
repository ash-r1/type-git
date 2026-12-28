---
'type-git': patch
---

Classify ssh and Git LFS failures that real OpenSSH, Git and git-lfs runs showed in the wrong
category.

- An ssh host key that OpenSSH cannot verify (`Host key verification failed.`: unknown with no
  terminal to ask, which is the default, or changed) is now `unknown` instead of a retryable
  `network` error, as retrying cannot help until someone checks the key.
- An ssh connection that breaks off after the transfer started is now `network` instead of
  `unknown`, matching an HTTP transfer that breaks off: OpenSSH's `Connection to <host> closed by
  remote host.`, `Read from remote host <host>: ...`, keepalive timeout and failed-write lines, and
  Git's `unexpected disconnect while reading sideband packet` (an HTTP push that the server
  answers with a status such as 413 or 500 stays `unknown`, although Git prints that line too).
- Git LFS transfers: a transfer that git-lfs reports as broken off or a server it cannot reach
  (`LFS: Put ...: connection reset by peer`, `LFS: unexpected EOF`,
  `batch response: ... connection refused`) is now `network` instead of `unknown`. A full server
  in git-lfs 3's wording (`LFS: Insufficient server storage`, or a 507 error for one object) and
  a downloaded object whose content does not match its ID are now `lfs` instead of `unknown`.
- A pack from the server with a damaged object in it (`fatal: pack has bad object at offset`) is
  now `corruption` instead of `unknown`.
