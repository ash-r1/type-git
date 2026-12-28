---
'type-git': patch
---

Classify ssh and Git LFS failures that real OpenSSH, PuTTY plink, Git and git-lfs runs showed in the wrong
category.

- An ssh host key that OpenSSH cannot verify (`Host key verification failed.`: unknown with no
  terminal to ask, which is the default, or changed) is now `unknown` instead of a retryable
  `network` error, as retrying cannot help until someone checks the key.
- An ssh connection that breaks off after the transfer started is now `network` instead of
  `unknown`, matching an HTTP transfer that breaks off: OpenSSH's `Connection to <host> closed by
  remote host.`, `Read from remote host <host>: ...`, keepalive timeout and failed-write lines, and
  Git's `unexpected disconnect while reading sideband packet` (an HTTP push that the server
  answers with a status such as 413 or 500 stays `unknown`, although Git prints that line too).
- An ssh `ControlPath` too long for a socket name (`ControlPath too long`, 104 bytes on macOS) is
  now `unknown` instead of `network`, as retrying cannot help.
- PuTTY's plink: a host key or weak cryptography it refuses in batch mode is now `unknown`
  instead of `network`, as for OpenSSH; a server that accepts none of its keys, or a password
  prompt it cannot answer in batch mode, is now `auth` instead of `network`; and a connection the
  server closes during a transfer is now `network`.
- Git LFS transfers: a transfer that git-lfs reports as broken off or a server it cannot reach
  (`LFS: Put ...: connection reset by peer`, `LFS: unexpected EOF`,
  `batch response: ... connection refused`, and Windows' wording of a reset) is now `network`
  instead of `unknown`. A full server (`LFS: Insufficient server storage`, or a 507 error for one
  object of a batch) and a downloaded object whose content does not match its ID are now `lfs`
  instead of `unknown`; `isRetryable()` stays `false` for them, as a retry transfers the whole
  object again and fails the same way.
- Git LFS's smudge filter, which downloads objects during `clone`, `checkout`, `switch` and
  similar commands, now gets the same category as `lfsPull` and `lfsFetch` for the same failure.
  Two results change from earlier releases:
  - A downloaded object whose content does not match its ID is still `lfs`, but `isRetryable()`
    is now `false` instead of `true`.
  - A download that breaks off, or an LFS server that refuses the connection, is now `network`
    instead of `lfs`. `isRetryable()` stays `true`.

  Other smudge failures (`smudge filter lfs failed` with no recognized cause, or an error answer
  from the batch API) stay `lfs` and retryable.
- A pack from the server with a damaged object in it (`fatal: pack has bad object at offset`) is
  now `corruption` instead of `unknown`.
