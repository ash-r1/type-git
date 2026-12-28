---
'type-git': patch
---

Classify two ssh failures that real OpenSSH and Git runs showed in the wrong category.

- An ssh host key that OpenSSH cannot verify (`Host key verification failed.`: unknown with no
  terminal to ask, which is the default, or changed) is now `unknown` instead of a retryable
  `network` error, as retrying cannot help until someone checks the key.
- An ssh connection that breaks off after the transfer started is now `network` instead of
  `unknown`, matching an HTTP transfer that breaks off: OpenSSH's `Connection to <host> closed by
  remote host.`, `Read from remote host <host>: ...`, keepalive timeout and failed-write lines, and
  Git's `unexpected disconnect while reading sideband packet` (an HTTP push that the server
  answers with a status such as 413 or 500 stays `unknown`, although Git prints that line too).
