---
'type-git': patch
---

The Node.js adapter reports a child that closes its standard input early as `stdinError: 'ENOTCONN'`
on macOS, where the write fails with that code, instead of failing the command with `SpawnFailed`.
