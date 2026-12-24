---
"type-git": patch
---

The message, `context.stderr`, `context.workdir`, `context.gitDir` and `context.firstProbe.stderr`
of a `GitError`, the `stderr` of audit `end` events and the lines passed to `onTrace` replace URL
user information with `***`, and the value after an `extraHeader` key or a header that curl
tracing prints; a trace line that echoes a command line keeps only its program and command and
replaces the rest with `***`. The paths of audit events
are redacted too, and `isLockConflict()` and `pushRejections()` still read the stderr Git wrote. The message
taken from standard error skips trace lines and the lines of a value they echo. In the reported argv, every word after
`bisect run` and `for-each-repo` is replaced, as after `submodule foreach`. `stdout` and the
results of `raw()` and other commands are unchanged.
